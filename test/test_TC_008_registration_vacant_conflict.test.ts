import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { ADDRESS_CONFLICT_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, countRows, mailJobs, postRegistration, registrationBody } from './helpers/app.js';

// TC-008（FR-007、API）: vacant_* の住所を選ぶと、active の住所と同じ本文の 409 になり、何も作らず、
// J18 `mail.send` も積まない（YGO-091、ADR-0082 の D3・api.md §7 F-02、MVP の候補は ADR-0062 の D3）。
// vacant_* の行は DB に直接入れる [assumed]（退去は M6）。登録は postRegistration で送り、呼ぶたびに
// 別の IP にする（登録の流量の制限の 429 に当たらない）。

let t: TestApp;
let activeConflict: Buffer;

beforeAll(async () => {
  t = await buildTestApp();
  const address = ADDRESS_POOL[2468]!;
  const first = await postRegistration(t, registrationBody(address));
  expect(first.statusCode).toBe(201);
  const again = await postRegistration(t, registrationBody(address));
  expect(again.statusCode).toBe(409);
  activeConflict = again.rawPayload;
});

afterAll(async () => {
  await t.close();
});

const CASES = [
  { status: 'vacant_deleted', address: ADDRESS_POOL[11]! },
  { status: 'vacant_forwarded', address: ADDRESS_POOL[22]! },
  { status: 'vacant_expired', address: ADDRESS_POOL[33]! },
];

describe('TC-008 空き家の住所の登録', () => {
  test.each(CASES)(
    'TC-008 $status の住所を選ぶと 409 で、active の住所の 409 と本文がバイト単位で同じで、何も作らず J18 を積まない',
    async ({ status, address }) => {
      const now = t.clock.now();
      await t.db.query(
        `INSERT INTO addresses (address_text, status, created_at, vacated_at) VALUES ($1, $2, $3, $3)`,
        [address, status, now],
      );
      if (status === 'vacant_deleted') {
        // 退去した後の形の居住記録（居住者は消し、居住は終わっている）。
        await t.db.query(
          `INSERT INTO tenancies (resident_id, address_id, started_at, ended_at, is_current, resident_erased_at)
           SELECT NULL, id, $2, $2, false, $2 FROM addresses WHERE address_text = $1`,
          [address, now],
        );
      }

      const before = await countRows(t.db);
      const jobsBefore = (await mailJobs(t.db)).length;
      const res = await postRegistration(t, registrationBody(address));
      expect(res.statusCode).toBe(409);
      expect(res.rawPayload.equals(activeConflict)).toBe(true);
      expect(res.rawPayload.equals(Buffer.from(ADDRESS_CONFLICT_BODY, 'utf8'))).toBe(true);
      expect((res.json() as { error: { code: string } }).error.code).toBe('conflict');
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(res.headers['cache-control']).toBe('no-store');
      expect(await countRows(t.db)).toEqual(before);
      expect((await mailJobs(t.db)).length).toBe(jobsBefore);

      const a = await t.db.query<{ status: string }>('SELECT status FROM addresses WHERE address_text = $1', [address]);
      expect(a.rows.map((r) => r.status)).toEqual([status]);
      const cur = await t.db.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM tenancies t JOIN addresses a ON a.id = t.address_id
         WHERE a.address_text = $1 AND t.is_current`,
        [address],
      );
      expect(cur.rows[0]!.n).toBe(0);
    },
  );
});
