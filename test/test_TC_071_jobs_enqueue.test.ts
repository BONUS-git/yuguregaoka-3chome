import { randomUUID } from 'node:crypto';
import pg from 'pg';
import PgBoss from 'pg-boss';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createEnqueue, JobPayloadError, type Enqueue, type JobRequest } from '../src/jobs/enqueue.js';

// TC-071（NFR-061, FR-010, FR-091、部品）: ジョブを積む口（YGO-081、async.md §1 の 2・§5）。
// 呼び出し側のトランザクションの中で pgboss.job に積み、COMMIT で見え、ROLLBACK で残らないこと。
// singletonKey と §5 の設定、形の外の要求を積まないこと。DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。
// pg-boss の表とキューは scripts/check.sh の 5 の段がひな型の DB に入れている。偽の値は example.invalid。
// 登録で J18 が積まれること（TC-019）と J14（TC-017）は、それぞれ YGO-094・YGO-092 で確かめる。

let tx: pg.Client;
let outside: pg.Client;
let boss: PgBoss;
let enqueue: Enqueue;

beforeAll(async () => {
  tx = new pg.Client({ connectionString: process.env.DATABASE_URL });
  outside = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await tx.connect();
  await outside.connect();
  // start() はしない。send は渡した接続だけを使うので、pg-boss 自身の接続は開かない。
  boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  enqueue = createEnqueue(boss);
});

afterAll(async () => {
  await tx.end();
  await outside.end();
});

type JobRow = {
  id: string;
  name: string;
  data: unknown;
  singleton_key: string | null;
  retry_limit: number;
  retry_backoff: boolean;
  retry_delay: number;
  expire_seconds: string;
};

async function jobsByKey(key: string): Promise<JobRow[]> {
  const r = await outside.query<JobRow>(
    `SELECT id, name, data, singleton_key, retry_limit, retry_backoff, retry_delay,
            extract(epoch FROM expire_in)::int::text AS expire_seconds
       FROM pgboss.job WHERE singleton_key = $1 ORDER BY created_on`,
    [key],
  );
  return r.rows;
}

async function countJobs(): Promise<number> {
  const r = await outside.query<{ n: string }>('SELECT count(*) AS n FROM pgboss.job');
  return Number(r.rows[0]!.n);
}

async function insertResident(client: pg.Client): Promise<string> {
  const r = await client.query<{ id: string }>(
    `INSERT INTO residents (age_at_registration, age_base_date, birthday_month, birthday_day, created_at)
     VALUES (30, '2026-12-01', 4, 1, now()) RETURNING id`,
  );
  return r.rows[0]!.id;
}

async function residentExists(id: string): Promise<boolean> {
  const r = await outside.query('SELECT 1 FROM residents WHERE id = $1', [id]);
  return r.rows.length === 1;
}

describe('TC-071 ジョブを積む口', () => {
  test('TC-071 J18 をトランザクションの中で積むと COMMIT までは見えず、COMMIT 後に §5 の設定の行と住民の行がある', async () => {
    const tokenId = randomUUID();
    const key = `mail.send:email_verification:${tokenId}`;
    await tx.query('BEGIN');
    const residentId = await insertResident(tx);
    const id = await enqueue(tx, { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: tokenId } });
    expect(id).toEqual(expect.any(String));
    expect(await jobsByKey(key)).toHaveLength(0);
    expect(await residentExists(residentId)).toBe(false);
    await tx.query('COMMIT');

    const rows = await jobsByKey(key);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id,
      name: 'mail.send',
      data: { kind: 'email_verification', auth_token_id: tokenId },
      singleton_key: key,
      retry_limit: 5,
      retry_backoff: true,
      retry_delay: 30,
      expire_seconds: '300',
    });
    expect(await residentExists(residentId)).toBe(true);
  });

  test('TC-071 ROLLBACK すると住民の行もジョブも残らない', async () => {
    const tokenId = randomUUID();
    await tx.query('BEGIN');
    const residentId = await insertResident(tx);
    const id = await enqueue(tx, { name: 'mail.send', data: { kind: 'password_reset', auth_token_id: tokenId } });
    expect(id).toEqual(expect.any(String));
    await tx.query('ROLLBACK');
    expect(await jobsByKey(`mail.send:password_reset:${tokenId}`)).toHaveLength(0);
    expect(await residentExists(residentId)).toBe(false);
  });

  test('TC-071 registration_attempt_notice は同じ住民へ 2 回積むと 2 回目が null で行は 1 つ、別の住民なら 2 行目ができる', async () => {
    const a = randomUUID();
    const b = randomUUID();
    await tx.query('BEGIN');
    const first = await enqueue(tx, { name: 'mail.send', data: { kind: 'registration_attempt_notice', resident_id: a } });
    await tx.query('COMMIT');
    await tx.query('BEGIN');
    const second = await enqueue(tx, { name: 'mail.send', data: { kind: 'registration_attempt_notice', resident_id: a } });
    const other = await enqueue(tx, { name: 'mail.send', data: { kind: 'registration_attempt_notice', resident_id: b } });
    await tx.query('COMMIT');

    expect(first).toEqual(expect.any(String));
    expect(second).toBeNull();
    expect(other).toEqual(expect.any(String));
    const rowsA = await jobsByKey(`mail.send:registration_attempt_notice:${a}`);
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]!.data).toEqual({ kind: 'registration_attempt_notice', resident_id: a });
    expect(await jobsByKey(`mail.send:registration_attempt_notice:${b}`)).toHaveLength(1);
  });

  test('TC-071 J14 は data が空でキーが日付ごと、同じ日の 2 回目は null で別の日は別の行になる', async () => {
    await tx.query('BEGIN');
    const first = await enqueue(tx, { name: 'retention.purge', date: '2026-12-01' });
    const again = await enqueue(tx, { name: 'retention.purge', date: '2026-12-01' });
    const next = await enqueue(tx, { name: 'retention.purge', date: '2026-12-02' });
    await tx.query('COMMIT');

    expect(first).toEqual(expect.any(String));
    expect(again).toBeNull();
    expect(next).toEqual(expect.any(String));
    const rows = await jobsByKey('retention.purge:2026-12-01');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: first,
      name: 'retention.purge',
      data: {},
      retry_limit: 3,
      retry_backoff: true,
      expire_seconds: '7200',
    });
    expect(await jobsByKey('retention.purge:2026-12-02')).toHaveLength(1);
  });

  test('TC-071 形の外の要求は JobPayloadError になり、値をメッセージに書かず、積まない', async () => {
    const bad: unknown[] = [
      { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: randomUUID(), email: 'test@example.invalid' } },
      { name: 'mail.send', data: { kind: 'welcome', auth_token_id: randomUUID() } },
      { name: 'mail.send', data: { kind: 'password_reset', auth_token_id: 'not-a-uuid' } },
      { name: 'retention.purge', date: '2026-1-1' },
      { name: 'account.erase', data: { resident_id: randomUUID() } },
    ];
    const before = await countJobs();
    await tx.query('BEGIN');
    for (const job of bad) {
      let caught: unknown;
      try {
        await enqueue(tx, job as JobRequest);
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(JobPayloadError);
      expect((caught as Error).message).not.toContain('example.invalid');
      expect((caught as Error).message).not.toContain('not-a-uuid');
    }
    await tx.query('COMMIT');
    expect(await countJobs()).toBe(before);
  });

  test('TC-071 pgboss.queue に mail.send と retention.purge が stately で入っている', async () => {
    const r = await outside.query<{ name: string; policy: string }>(
      `SELECT name, policy FROM pgboss.queue WHERE name IN ('mail.send', 'retention.purge') ORDER BY name`,
    );
    expect(r.rows).toEqual([
      { name: 'mail.send', policy: 'stately' },
      { name: 'retention.purge', policy: 'stately' },
    ]);
  });
});
