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

// TC-063（FR-127、API）: 登録の誕生日（MM-DD）。なし・13-01・02-30・04-31・4-1・""・401 は 400 validation_failed、
// 02-29 と 12-31 は 201（A-18、api.md §7 F-02・ADR-0093 の D5）。400 では行も J18 も残らない。201 では月と日を保存する。
// 流量の制限（security.md §3.5・ADR-0090 の D5）: 誕生日の 400 も試行として数え、上限を超えた IP では本文より先に 429。
// 値は偽物（example.com・文書用の範囲の IP）。時計は偽物。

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

async function birthdayOf(address: string): Promise<{ birthday_month: number; birthday_day: number } | undefined> {
  const id = await residentAt(t.db, address);
  if (id === undefined) return undefined;
  const r = await t.db.query<{ birthday_month: number; birthday_day: number }>(
    'SELECT birthday_month, birthday_day FROM residents WHERE id = $1',
    [id],
  );
  return r.rows[0];
}

describe('TC-063 登録の誕生日', () => {
  test('TC-063 誕生日がない・13-01・02-30・04-31・4-1・""・401・"0401" は 400 validation_failed で、行も J18 もできない', async () => {
    const before = await snapshot();
    const { birthday: _omit, ...noBirthday } = registrationBody(ADDRESS_POOL[7201]!);
    const cases: Array<[string, Record<string, unknown>]> = [['なし', noBirthday]];
    const values: unknown[] = ['13-01', '02-30', '04-31', '4-1', '', 401, '0401'];
    for (const [i, birthday] of values.entries()) {
      cases.push([JSON.stringify(birthday), { ...registrationBody(ADDRESS_POOL[7202 + i]!), birthday }]);
    }
    for (const [label, body] of cases) {
      const res = await postRegistration(t, body);
      expect(res.statusCode, label).toBe(400);
      expect((res.json() as { error: { code: string } }).error.code, label).toBe('validation_failed');
      expect(await birthdayOf(body.address as string), label).toBeUndefined();
    }
    expect(await snapshot()).toEqual(before);
  });

  test('TC-063 誕生日 02-29 と 12-31 は 201 で、月と日を保存する', async () => {
    const cases: Array<[string, number, number]> = [
      ['02-29', 2, 29],
      ['12-31', 12, 31],
    ];
    for (const [i, [birthday, month, day]] of cases.entries()) {
      const address = ADDRESS_POOL[7221 + i]!;
      const before = await snapshot();
      const res = await postRegistration(t, registrationBody(address, { birthday }));
      expect(res.statusCode, birthday).toBe(201);
      expect(await birthdayOf(address), birthday).toEqual({ birthday_month: month, birthday_day: day });
      const after = await snapshot();
      expect(after.rows.residents).toBe(before.rows.residents! + 1);
      expect(after.jobs).toBe(before.jobs + 1);
    }
  });

  test('TC-063 誕生日の 400 も流量の制限で数え、同じ IP の 4 回目は正しい本文でも 429 で何も作らない', async () => {
    const ip = newTestIp();
    const before = await snapshot();
    for (let i = 0; i < 3; i++) {
      const res = await postRegistration(t, registrationBody(ADDRESS_POOL[7231 + i]!, { birthday: '02-30' }), ip);
      expect(res.statusCode).toBe(400);
    }
    const address = ADDRESS_POOL[7241]!;
    const res = await postRegistration(t, registrationBody(address), ip);
    expect(res.statusCode).toBe(429);
    expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
    expect(await snapshot()).toEqual(before);
    const held = await t.db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
    expect(held.rows).toHaveLength(0);
  });

  test('TC-063 上限を超えた IP では、誕生日が正しくなくても 400 より先に 429', async () => {
    const ip = newTestIp();
    for (let i = 0; i < 3; i++) {
      expect((await postRegistration(t, registrationBody(ADDRESS_POOL[7251 + i]!), ip)).statusCode).toBe(201);
    }
    const before = await snapshot();
    const res = await postRegistration(t, registrationBody(ADDRESS_POOL[7261]!, { birthday: '13-01' }), ip);
    expect(res.statusCode).toBe(429);
    expect((res.json() as { error: { code: string } }).error.code).toBe('rate_limited');
    expect(await snapshot()).toEqual(before);
  });
});
