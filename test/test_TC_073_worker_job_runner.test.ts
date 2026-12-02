import { randomUUID } from 'node:crypto';
import pg from 'pg';
import PgBoss from 'pg-boss';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { FAKE_KEY_PREFIX, createWorkerKeyProvider } from '../src/adapters/keys/index.js';
import { MockMailAdapter } from '../src/adapters/mail/index.js';
import { FakeClock, jstDateOf } from '../src/clock.js';
import { ConfigError } from '../src/config.js';
import type { JobDeps, JobMeta } from '../src/job.js';
import { createEnqueue, type Enqueue } from '../src/jobs/enqueue.js';
import { createJobRunner, JobRunnerError, type JobHandlers, type JobQueue } from '../src/jobs/runner.js';
import { buildWorker } from '../src/worker.js';

// TC-073（NFR-061, FR-010, FR-091、部品）: worker のジョブの実行（YGO-084、async.md §5・ADR-0100）。
// 積んだ J14・J18 を取り、名前で登録したハンドラに時計・DB・メール・鍵とジョブの情報を渡して動かし、
// 成功で completed、失敗で retry（出力は例外の名前だけ）にすること。ポートは開かない。
// DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立て、pg-boss の表とキューは check.sh の 5 の段が入れている。
// ハンドラの中身は確かめない（J14・J18 の中身の TC は FR のチケットが書く）。偽の値は example.invalid と EXAMPLE_。

const START = '2026-11-30T15:30:00.000Z';
const MARKER = 'EXAMPLE_MARKER_DO_NOT_USE';
const url = (): string => process.env.DATABASE_URL!;

function workerEnv(overrides: Record<string, string | undefined> = {}): Record<string, string | undefined> {
  return {
    APP_ENV: 'test',
    DATABASE_URL: url(),
    LETTER_KEYRING: `${FAKE_KEY_PREFIX}:letter:1`,
    LETTER_KEY_CURRENT_VERSION: '1',
    EMAIL_KEYRING: `${FAKE_KEY_PREFIX}:email:1,${FAKE_KEY_PREFIX}:email:2`,
    EMAIL_KEY_CURRENT_VERSION: '2',
    PUBLIC_BASE_URL: 'https://town.example.invalid',
    ...overrides,
  };
}

let client: pg.Client;
let pool: pg.Pool;
let boss: PgBoss;
let enqueue: Enqueue;
let clock: FakeClock;
let mail: MockMailAdapter;
let deps: JobDeps;

beforeAll(async () => {
  client = new pg.Client({ connectionString: url() });
  await client.connect();
  pool = new pg.Pool({ connectionString: url() });
  boss = new PgBoss({ connectionString: url(), migrate: false, supervise: false, schedule: false });
  await boss.start();
  enqueue = createEnqueue(boss);
});

afterAll(async () => {
  await boss.stop({ graceful: false });
  await pool.end();
  await client.end();
});

beforeEach(async () => {
  // 前のテストのジョブを拾わないよう、毎回空にする。
  await client.query('DELETE FROM pgboss.job');
  clock = new FakeClock(START);
  mail = new MockMailAdapter();
  deps = {
    clock,
    db: pool,
    mail,
    keys: createWorkerKeyProvider({ emailKeyring: `${FAKE_KEY_PREFIX}:email:1`, emailKeyCurrentVersion: 1 }),
    publicBaseUrl: 'https://town.example.invalid',
  };
});

type JobRow = { state: string; retry_count: number; output: unknown };

async function jobRow(id: string): Promise<JobRow> {
  const r = await client.query<JobRow>('SELECT state, retry_count, output FROM pgboss.job WHERE id = $1', [id]);
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

async function enqueueMail(): Promise<{ id: string; tokenId: string }> {
  const tokenId = randomUUID();
  const id = await enqueue(client, { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: tokenId } });
  expect(id).toEqual(expect.any(String));
  return { id: id!, tokenId };
}

async function waitFor(cond: () => Promise<boolean>, ms = 5000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (await cond()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('待つ条件が時間内に満たされなかった');
}

describe('TC-073 worker のジョブの実行', () => {
  test('TC-073 J18 を積んで runOnce で取ると、ハンドラが中身・時計・DB・メール・鍵・ジョブの情報を受け取り completed になる', async () => {
    const { id, tokenId } = await enqueueMail();
    const seen: Array<Record<string, unknown>> = [];
    const runner = createJobRunner({
      queue: boss as unknown as JobQueue,
      deps,
      handlers: {
        'mail.send': async (payload, d, job) => {
          const r = await d.db.query<{ one: number }>('SELECT 1 AS one');
          await d.mail.send({ to: 'test@example.invalid', subject: 'example', text: 'example' });
          seen.push({
            payload,
            now: d.clock.now().toISOString(),
            one: r.rows[0]!.one,
            keyVersion: d.keys.email.currentVersion,
            job,
          });
        },
      },
    });

    const result = await runner.runOnce('mail.send');
    expect(result).toEqual({ id, name: 'mail.send', ok: true });
    expect(seen).toEqual([
      {
        payload: { kind: 'email_verification', auth_token_id: tokenId },
        now: START,
        one: 1,
        keyVersion: 1,
        job: { id, name: 'mail.send', retryCount: 0, retryLimit: 5 } satisfies JobMeta,
      },
    ]);
    expect(mail.sent).toHaveLength(1);
    expect((await jobRow(id)).state).toBe('completed');
  });

  test('TC-073 J14 を時計の JST の日付で積むと、中身 {} でハンドラが動き completed になる', async () => {
    const date = jstDateOf(clock.now());
    expect(date).toBe('2026-12-01');
    const id = await enqueue(client, { name: 'retention.purge', date });
    expect(id).toEqual(expect.any(String));
    const payloads: unknown[] = [];
    const runner = createJobRunner({
      queue: boss as unknown as JobQueue,
      deps,
      handlers: {
        'retention.purge': async (payload) => {
          payloads.push(payload);
        },
      },
    });
    expect(await runner.runOnce('retention.purge')).toEqual({ id, name: 'retention.purge', ok: true });
    expect(payloads).toEqual([{}]);
    expect((await jobRow(id!)).state).toBe('completed');
  });

  test('TC-073 キューが空なら runOnce は null を返し、ハンドラを呼ばない', async () => {
    let calls = 0;
    const runner = createJobRunner({
      queue: boss as unknown as JobQueue,
      deps,
      handlers: { 'mail.send': async () => void calls++, 'retention.purge': async () => void calls++ },
    });
    expect(await runner.runOnce('mail.send')).toBeNull();
    expect(await runner.runOnce('retention.purge')).toBeNull();
    expect(await runner.drain()).toEqual([]);
    expect(calls).toBe(0);
  });

  test('TC-073 ハンドラが投げると retry になり、出力は例外の名前だけで、直後の runOnce は null', async () => {
    const { id } = await enqueueMail();
    const runner = createJobRunner({
      queue: boss as unknown as JobQueue,
      deps,
      handlers: {
        'mail.send': async () => {
          throw new Error(MARKER);
        },
      },
    });
    expect(await runner.runOnce('mail.send')).toEqual({ id, name: 'mail.send', ok: false });
    const row = await jobRow(id);
    expect(row.state).toBe('retry');
    // pg-boss 10 は retry_count を次に取るときに 1 増やす（fail では増やさない）。
    expect(row.retry_count).toBe(0);
    expect(row.output).toEqual({ error: 'Error' });
    expect(JSON.stringify(row.output)).not.toContain(MARKER);
    // mail.send は再試行まで retryDelay（30 秒）待つので、すぐには取れない。
    expect(await runner.runOnce('mail.send')).toBeNull();
  });

  test('TC-073 登録していない名前と M1 の外の名前は JobRunnerError で断り、ジョブは created のまま。正しくないハンドラも断る', async () => {
    const { id } = await enqueueMail();
    const runner = createJobRunner({
      queue: boss as unknown as JobQueue,
      deps,
      handlers: { 'retention.purge': async () => undefined },
    });
    await expect(runner.runOnce('mail.send')).rejects.toBeInstanceOf(JobRunnerError);
    await expect(runner.runOnce('delivery.tick' as 'mail.send')).rejects.toBeInstanceOf(JobRunnerError);
    expect((await jobRow(id)).state).toBe('created');

    const bad = (handlers: unknown) => () =>
      createJobRunner({ queue: boss as unknown as JobQueue, deps, handlers: handlers as JobHandlers });
    expect(bad({ 'delivery.tick': async () => undefined })).toThrow(JobRunnerError);
    expect(bad({ 'mail.send': 'example' })).toThrow(JobRunnerError);
  });

  test('TC-073 buildWorker が環境変数からモックのメール・EMAIL_KEYRING の鍵だけ・渡した時計をそろえ、積んだジョブを動かす', async () => {
    const seen: string[] = [];
    const worker = await buildWorker({
      env: workerEnv(),
      clock,
      supervise: false,
      handlers: {
        'mail.send': async (_payload, d, job) => {
          seen.push(`${job.id}@${d.clock.now().toISOString()}`);
        },
      },
    });
    try {
      expect(worker.deps.clock).toBe(clock);
      expect(worker.deps.mail).toBeInstanceOf(MockMailAdapter);
      expect(worker.deps.db).toBeInstanceOf(pg.Pool);
      expect(Object.keys(worker.deps.keys)).toEqual(['email']);
      expect(worker.deps.keys.email.currentVersion).toBe(2);
      expect(worker.deps.keys.email.versions).toEqual([1, 2]);

      const { id } = await enqueueMail();
      const results = await worker.drain();
      expect(results).toEqual([{ id, name: 'mail.send', ok: true }]);
      expect(seen).toEqual([`${id}@${START}`]);
      expect((await jobRow(id)).state).toBe('completed');
    } finally {
      await worker.stop();
    }
    await expect(worker.stop()).resolves.toBeUndefined();
  });

  test('TC-073 PUBLIC_BASE_URL がないと buildWorker は ConfigError で止まる', async () => {
    const err = await buildWorker({ env: workerEnv({ PUBLIC_BASE_URL: undefined }), handlers: {}, supervise: false })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConfigError);
    expect((err as ConfigError).problems.some((p) => p.startsWith('PUBLIC_BASE_URL'))).toBe(true);
  });

  test('TC-073 start のあとに積んだジョブは動き、stop のあとに積んだジョブは動かない', async () => {
    const done: string[] = [];
    const worker = await buildWorker({
      env: workerEnv(),
      clock,
      supervise: false,
      pollIntervalMs: 20,
      handlers: {
        'retention.purge': async (_payload, _d, job) => {
          done.push(job.id);
        },
      },
    });
    let first: string | null;
    try {
      worker.start();
      first = await enqueue(client, { name: 'retention.purge', date: '2026-12-01' });
      await waitFor(async () => (await jobRow(first!)).state === 'completed');
    } finally {
      await worker.stop();
    }
    const second = await enqueue(client, { name: 'retention.purge', date: '2026-12-02' });
    await new Promise((r) => setTimeout(r, 200));
    expect((await jobRow(second!)).state).toBe('created');
    expect(done).toEqual([first!]);
  });
});
