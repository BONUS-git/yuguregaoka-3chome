import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import {
  type TestApp,
  buildTestApp,
  countRows,
  mailJobs,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-045（FR-113、API）: 登録の年齢。なし・-1・1000・1.5・"30" は 400 validation_failed、0 と 999 は 201（A-18、
// api.md §7 F-02・ADR-0093 の D1）。400 では行も J18 も残らない。201 では 4 列を保存する。
// 流量の制限（security.md §3.5・ADR-0090 の D5）: 年齢の 400 も試行として数え、上限を超えた IP では本文より先に 429。
// 値は偽物（example.com・文書用の範囲の IP）。時計は偽物（JST の 2026-12-01）。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

async function snapshot(): Promise<{ rows: Record<string, number>; jobs: number }> {
  return { rows: await countRows(t.db), jobs: (await mailJobs(t.db)).length };
}

type ResidentRow = {
  age_at_registration: number;
  age_base_date: string;
  birthday_month: number;
  birthday_day: number;
};

async function residentRow(address: string): Promise<ResidentRow | undefined> {
  const id = await residentAt(t.db, address);
  if (id === undefined) return undefined;
  const r = await t.db.query<ResidentRow>(
    `SELECT age_at_registration, age_base_date::text AS age_base_date, birthday_month, birthday_day
     FROM residents WHERE id = $1`,
    [id],
  );
  return r.rows[0];
}

describe('TC-045 登録の年齢', () => {
  test('TC-045 年齢がない・-1・1000・1.5・"30" は 400 validation_failed で、行も J18 もできない', async () => {
    const before = await snapshot();
    const cases: Array<[string, Record<string, unknown>]> = [];
    const { age: _omit, ...noAge } = registrationBody(ADDRESS_POOL[7101]!);
    cases.push(['なし', noAge]);
    cases.push(['-1', { ...registrationBody(ADDRESS_POOL[7102]!), age: -1 }]);
    cases.push(['1000', { ...registrationBody(ADDRESS_POOL[7103]!), age: 1000 }]);
    cases.push(['1.5', { ...registrationBody(ADDRESS_POOL[7104]!), age: 1.5 }]);
    cases.push(['"30"', { ...registrationBody(ADDRESS_POOL[7105]!), age: '30' }]);
    for (const [label, body] of cases) {
      const res = await postRegistration(t, body);
      expect(res.statusCode, label).toBe(400);
      expect((res.json() as { error: { code: string } }).error.code, label).toBe('validation_failed');
      expect(await residentRow(body.address as string), label).toBeUndefined();
    }
    expect(await snapshot()).toEqual(before);
  });

  test('TC-045 年齢 0 と 999 は 201 で、年齢・基準の日（JST の登録の日）・誕生日を保存する', async () => {
    for (const [i, age] of [0, 999].entries()) {
      const address = ADDRESS_POOL[7111 + i]!;
      const before = await snapshot();
      const res = await postRegistration(t, registrationBody(address, { age, birthday: '04-01' }));
      expect(res.statusCode).toBe(201);
      expect(res.json()).toEqual({ status: 'accepted' });
      expect(await residentRow(address)).toEqual({
        age_at_registration: age,
        age_base_date: '2026-12-01',
        birthday_month: 4,
        birthday_day: 1,
      });
      const after = await snapshot();
      expect(after.rows.residents).toBe(before.rows.residents! + 1);
      expect(after.jobs).toBe(before.jobs + 1);
    }
  });

  test('TC-045 年齢の 400 も流量の制限で数え、同じ IP の 4 回目は正しい本文でも 429 で何も作らない', async () => {
    const ip = newTestIp();
    const before = await snapshot();
    for (let i = 0; i < 3; i++) {
      const res = await postRegistration(t, { ...registrationBody(ADDRESS_POOL[7121 + i]!), age: 1000 }, ip);
      expect(res.statusCode).toBe(400);
    }
    const address = ADDRESS_POOL[7131]!;
    const res = await postRegistration(t, registrationBody(address), ip);
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
    expect(await snapshot()).toEqual(before);
    const held = await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
    expect(held.rows).toHaveLength(0);
  });

  test('TC-045 上限を超えた IP では、年齢が正しくなくても 400 より先に 429', async () => {
    const ip = newTestIp();
    for (let i = 0; i < 3; i++) {
      expect((await postRegistration(t, registrationBody(ADDRESS_POOL[7141 + i]!), ip)).statusCode).toBe(201);
    }
    const before = await snapshot();
    const res = await postRegistration(t, { ...registrationBody(ADDRESS_POOL[7151]!), age: -1 }, ip);
    expect(res.statusCode).toBe(429);
    expect((res.json() as { error: { code: string } }).error.code).toBe('rate_limited');
    expect(await snapshot()).toEqual(before);
  });
});
