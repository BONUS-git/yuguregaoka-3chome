import { afterAll, afterEach, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { type TestApp, buildTestApp, newTestIp } from './helpers/app.js';

// TC-057（FR-115、API、YGO-117）: active と dormant の住所は occupied: true、addresses に行のない住所と
// vacant_deleted・vacant_forwarded・vacant_expired は false（ADR-0084 の D13、api.md §7 F-19）。状態の種類は返さない。
// 行は TC-007 と同じく addresses に直接入れる [assumed]（休眠・退去は M1 の外）。要求は呼ぶたびに別の IP。

const CASES = [
  { status: 'active', occupied: true },
  { status: 'dormant', occupied: true },
  { status: 'vacant_deleted', occupied: false },
  { status: 'vacant_forwarded', occupied: false },
  { status: 'vacant_expired', occupied: false },
] as const;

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

async function occupancy(): Promise<Map<string, boolean>> {
  const res = await t.app.inject({ method: 'GET', url: '/api/v1/addresses/occupancy', remoteAddress: newTestIp() });
  expect(res.statusCode).toBe(200);
  expect(res.body).not.toMatch(/active|dormant|vacant|status/);
  const houses = (res.json() as { houses: { address: string; occupied: boolean }[] }).houses;
  return new Map(houses.map((h) => [h.address, h.occupied]));
}

describe('TC-057 入居の一覧の occupied と状態の対応', () => {
  test('TC-057 active・dormant だけが true、vacant_* の 3 つと行のない住所は false', async () => {
    const rows = CASES.flatMap((c, k) => [0, 1].map((j) => ({ a: ADDRESS_POOL[300 + k * 7 + j]!, ...c })));
    await t.db.query(
      `INSERT INTO addresses (address_text, status, created_at, vacated_at)
       SELECT a, s, $3, CASE WHEN s LIKE 'vacant_%' THEN $3::timestamptz END FROM unnest($1::text[], $2::text[]) AS x(a, s)`,
      [rows.map((r) => r.a), rows.map((r) => r.status), t.clock.now()],
    );

    const got = await occupancy();
    expect(got.size).toBe(ADDRESS_POOL.length);
    for (const r of rows) expect(got.get(r.a), `${r.status} ${r.a}`).toBe(r.occupied);

    const inDb = new Set(rows.map((r) => r.a));
    const trueCount = [...got.values()].filter(Boolean).length;
    expect(trueCount).toBe(rows.filter((r) => r.occupied).length);
    for (const [a, occupied] of got) if (!inDb.has(a)) expect(occupied).toBe(false);
  });

  test('TC-057 行がない街では、すべての家が false', async () => {
    const got = await occupancy();
    expect(got.size).toBe(ADDRESS_POOL.length);
    expect([...got.values()].every((v) => v === false)).toBe(true);
  });
});
