import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { type TestApp, buildTestApp, newTestIp } from './helpers/app.js';

// TC-007（FR-007、API）: 候補は addresses に行のない住所だけで、vacant_* の住所は候補に出ない
// （YGO-091、ADR-0062 の D3、api.md §7 F-01）。vacant_* の行は DB に直接入れる [assumed]（退去は M6）。
// 候補の要求は呼ぶたびに別の IP にする（入居の一覧と候補の流量の制限の数えを分ける）。

const VACANT = ['vacant_deleted', 'vacant_forwarded', 'vacant_expired'] as const;

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterEach(async () => {
  await t.db.query('DELETE FROM tenancies');
  await t.db.query('DELETE FROM addresses');
});

afterAll(async () => {
  await t.close();
});

async function candidates(): Promise<string[]> {
  const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  return (res.json() as { candidates: { address: string }[] }).candidates.map((c) => c.address);
}

/** 退去した後の形の tenancies 行（居住者は消し、居住は終わっている）。 */
async function insertEndedTenancy(address: string): Promise<void> {
  await t.db.query(
    `INSERT INTO tenancies (resident_id, address_id, started_at, ended_at, is_current, resident_erased_at)
     SELECT NULL, id, $2, $2, false, $2 FROM addresses WHERE address_text = $1`,
    [address, t.clock.now()],
  );
}

describe('TC-007 候補から空き家を除く', () => {
  test('TC-007 vacant_deleted・vacant_forwarded・vacant_expired の住所は候補に出ず、addresses に行のない住所だけを返す', async () => {
    const left = [ADDRESS_POOL[7]!, ADDRESS_POOL[3000]!, ADDRESS_POOL[ADDRESS_POOL.length - 2]!];
    const rest = ADDRESS_POOL.filter((a) => !left.includes(a));
    const statuses = rest.map((_, i) => VACANT[i % VACANT.length]!);
    await t.db.query(
      `INSERT INTO addresses (address_text, status, created_at, vacated_at)
       SELECT a, s, $3, $3 FROM unnest($1::text[], $2::text[]) AS x(a, s)`,
      [rest, statuses, t.clock.now()],
    );
    await insertEndedTenancy(rest[0]!);

    for (let i = 0; i < 5; i++) {
      const got = await candidates();
      expect([...got].sort()).toEqual([...left].sort());
    }
  });

  test('TC-007 空き家と active が混ざっても、候補に vacant_* の住所が 1 つも入らない', async () => {
    const vacant = VACANT.flatMap((s, k) => [0, 1, 2].map((j) => ({ a: ADDRESS_POOL[100 + k * 10 + j]!, s })));
    const active = [ADDRESS_POOL[200]!, ADDRESS_POOL[201]!, ADDRESS_POOL[202]!].map((a) => ({ a, s: 'active' }));
    const rows = [...vacant, ...active];
    await t.db.query(
      `INSERT INTO addresses (address_text, status, created_at)
       SELECT a, s, $3 FROM unnest($1::text[], $2::text[]) AS x(a, s)`,
      [rows.map((r) => r.a), rows.map((r) => r.s), t.clock.now()],
    );
    await insertEndedTenancy(vacant[0]!.a);

    const inDb = new Set(rows.map((r) => r.a));
    for (let i = 0; i < 20; i++) {
      const got = await candidates();
      expect(got.length).toBeGreaterThanOrEqual(2);
      for (const a of got) expect(inDb.has(a)).toBe(false);
    }
  });
});
