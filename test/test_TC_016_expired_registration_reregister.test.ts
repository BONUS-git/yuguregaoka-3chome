import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { TEST_START, type TestApp, buildTestApp, countRows, registrationBody } from './helpers/app.js';
import { hasAddressRow, insertVerificationToken, residentAt, rowsOfResident } from './helpers/registrations.js';

// TC-016（FR-010、API）: 時計を差し替える。確認が済まない登録の住所は 24 時間の中（23 時間 59 分・ちょうど 24 時間）では
// 409。24 時間を過ぎると、登録の経路が期限切れの登録の行を消してから割り当て、201（YGO-092、ADR-0087 の D1・D5、ADR-0112）。
// 同じメールアドレスの期限切れの登録も消す。確認が済んだ登録は 24 時間を過ぎても残る。値は偽物（example.com）。

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const start = new Date(TEST_START).getTime();
const at = (ms: number): Date => new Date(start + ms);

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

beforeEach(() => {
  t.clock.set(TEST_START);
});

async function post(body: object): Promise<number> {
  const res = await t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload: body });
  return res.statusCode;
}

describe('TC-016 期限切れの確認が済まない登録の住所の登録し直し', () => {
  test('TC-016 23 時間 59 分とちょうど 24 時間では 409 で行が増えず、24 時間 1 分では古い登録の行を消して 201', async () => {
    const address = ADDRESS_POOL[2001]!;
    expect(await post(registrationBody(address))).toBe(201);
    const old = (await residentAt(t.db, address))!;
    expect(old).toEqual(expect.any(String));
    await insertVerificationToken(t.db, old, t.clock.now());

    t.clock.set(at(DAY - MINUTE));
    const before = await countRows(t.db);
    expect(await post(registrationBody(address))).toBe(409);
    expect(await countRows(t.db)).toEqual(before);

    t.clock.set(at(DAY));
    expect(await post(registrationBody(address))).toBe(409);
    expect(await countRows(t.db)).toEqual(before);
    expect(await residentAt(t.db, address)).toBe(old);

    t.clock.set(at(DAY + MINUTE));
    expect(await post(registrationBody(address))).toBe(201);
    expect(await rowsOfResident(t.db, old)).toEqual({
      residents: 0,
      credentials: 0,
      tenancies: 0,
      addresses: 0,
      auth_tokens: 0,
    });
    const fresh = await residentAt(t.db, address);
    expect(fresh).toEqual(expect.any(String));
    expect(fresh).not.toBe(old);
    expect(await countRows(t.db)).toEqual(before);
  });

  test('TC-016 同じメールアドレスで別の住所に登録し直すと、24 時間の中は行を作らず、過ぎたあとは古い住所の行を消して新しい住所を割り当てる', async () => {
    const first = ADDRESS_POOL[3001]!;
    const second = ADDRESS_POOL[3002]!;
    const body = registrationBody(first);
    expect(await post(body)).toBe(201);
    const old = (await residentAt(t.db, first))!;

    t.clock.set(at(DAY - MINUTE));
    const before = await countRows(t.db);
    expect(await post({ ...body, address: second })).toBe(201);
    expect(await countRows(t.db)).toEqual(before);
    expect(await hasAddressRow(t.db, second)).toBe(false);
    expect(await residentAt(t.db, first)).toBe(old);

    t.clock.set(at(DAY + MINUTE));
    expect(await post({ ...body, address: second })).toBe(201);
    expect(await hasAddressRow(t.db, first)).toBe(false);
    expect(await hasAddressRow(t.db, second)).toBe(true);
    expect((await rowsOfResident(t.db, old)).residents).toBe(0);
    expect(await countRows(t.db)).toEqual(before);
  });

  test('TC-016 確認が済んだ登録の住所は 24 時間を過ぎても 409 で、行が消えない', async () => {
    const address = ADDRESS_POOL[4001]!;
    expect(await post(registrationBody(address))).toBe(201);
    const verified = (await residentAt(t.db, address))!;
    await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [
      verified,
      at(60 * MINUTE),
    ]);

    t.clock.set(at(2 * DAY));
    const before = await countRows(t.db);
    expect(await post(registrationBody(address))).toBe(409);
    expect(await countRows(t.db)).toEqual(before);
    expect(await residentAt(t.db, address)).toBe(verified);
  });
});
