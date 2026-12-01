import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { ADDRESS_CONFLICT_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, countRows, registrationBody } from './helpers/app.js';

// TC-015（FR-010、API）: active の住所を選ぶと 409 で、本文は TC-006 の 409 と同じ 1 つの定数
// （ADDRESS_CONFLICT_BODY）とバイト単位で同じ。何も作らない（YGO-090、ADR-0082 の D3）。
// 同時の登録の 409（TC-006）そのものは、そのチケットで確かめる。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

describe('TC-015 active の住所の登録', () => {
  test('TC-015 登録で active になった住所をもう一度選ぶと 409 で、本文が定数とバイト単位で同じで、行が増えない', async () => {
    const address = ADDRESS_POOL[1234]!;
    const first = await t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload: registrationBody(address) });
    expect(first.statusCode).toBe(201);

    const before = await countRows(t.db);
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload: registrationBody(address) });
    expect(res.statusCode).toBe(409);
    expect(res.rawPayload.equals(Buffer.from(ADDRESS_CONFLICT_BODY, 'utf8'))).toBe(true);
    expect((res.json() as { error: { code: string } }).error.code).toBe('conflict');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(await countRows(t.db)).toEqual(before);
  });

  test('TC-015 DB に active の行を置いた住所でも同じ 409 と同じ本文で、何も作らない', async () => {
    const address = ADDRESS_POOL[4321]!;
    await t.db.query(`INSERT INTO addresses (address_text, status, created_at) VALUES ($1, 'active', $2)`, [
      address,
      t.clock.now(),
    ]);
    const before = await countRows(t.db);
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload: registrationBody(address) });
    expect(res.statusCode).toBe(409);
    expect(res.rawPayload.equals(Buffer.from(ADDRESS_CONFLICT_BODY, 'utf8'))).toBe(true);
    expect(await countRows(t.db)).toEqual(before);
  });
});
