import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import {
  type TestApp,
  buildTestApp,
  countRows,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { countAllPublicTables, hasAddressRow, residentAt } from './helpers/registrations.js';

// TC-097（FR-092、API）: 使用中のメールアドレスでの登録の応答（YGO-122、api.md §7 F-02 の POST /api/v1/registrations・
// security.md §3.1・§3.5・ADR-0102 の D8・ADR-0080 の D4・ADR-0088）。
// 確認が済んだ住民・確認が済まず 24 時間の中の登録・使われていないメールアドレスで、応答（状態・本文のバイト・date を除く
// ヘッダ）が同じで、使用中かどうかが外から分からないこと、使用中なら行を作らず住所も押さえないこと、400・409 が
// メールアドレスの確かめより先なこと、使用中のメールアドレスの要求も登録の流量の制限（同じ IP の 1 時間 3 回・1 日 10 回）に
// 数えられ、429 の本文が同じで Retry-After がないことを確かめる。
// 持ち主への知らせの J18 を積むことは TC-027 が確かめる（YGO-141）。ここでは積む数に依らない形にする。
// 値は偽物（example.com・EXAMPLE_KEY_DO_NOT_USE の接頭辞の鍵・文書用の範囲の IP）。

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

/** 外から見える応答（状態・本文のバイト・date を除くヘッダ）。 */
function visible(res: LightMyRequestResponse): { status: number; body: string; headers: Record<string, unknown> } {
  const { date: _date, ...headers } = res.headers;
  return { status: res.statusCode, body: res.rawPayload.toString('base64'), headers };
}

/** 登録した持ち主のメールアドレス。verified なら確認が済んだ住民にする。 */
async function ownerEmail(app: TestApp, address: string, verified: boolean): Promise<string> {
  const body = registrationBody(address);
  expect((await postRegistration(app, body)).statusCode).toBe(201);
  const residentId = (await residentAt(app.db, address))!;
  expect(residentId).toEqual(expect.any(String));
  if (verified) {
    await app.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [residentId, app.clock.now()]);
  }
  return body.email;
}

describe('TC-097 使用中のメールアドレスでの登録の応答', () => {
  test('TC-097 確認済み・未確認（24 時間の中）・使われていないメールアドレスで、201 と本文のバイトと date のほかのヘッダが同じで、Set-Cookie がない', async () => {
    const verified = await ownerEmail(t, ADDRESS_POOL[9401]!, true);
    const unverified = await ownerEmail(t, ADDRESS_POOL[9402]!, false);

    const fresh = await postRegistration(t, registrationBody(ADDRESS_POOL[9411]!));
    const inUseVerified = await postRegistration(t, registrationBody(ADDRESS_POOL[9412]!, { email: verified }));
    const inUseUnverified = await postRegistration(t, registrationBody(ADDRESS_POOL[9413]!, { email: unverified }));

    expect(fresh.statusCode).toBe(201);
    expect(fresh.json()).toEqual({ status: 'accepted' });
    expect(fresh.headers['set-cookie']).toBeUndefined();
    expect(fresh.headers['cache-control']).toBe('no-store');
    expect(visible(inUseVerified)).toEqual(visible(fresh));
    expect(visible(inUseUnverified)).toEqual(visible(fresh));
  });

  test('TC-097 大文字の形の使用中のメールアドレスでも、使われていないメールアドレスと同じ応答で、行を作らない', async () => {
    const email = await ownerEmail(t, ADDRESS_POOL[9421]!, true);
    const fresh = await postRegistration(t, registrationBody(ADDRESS_POOL[9422]!));
    const before = await countRows(t.db);
    const address = ADDRESS_POOL[9423]!;
    const upper = await postRegistration(t, registrationBody(address, { email: email.toUpperCase() }));
    expect(visible(upper)).toEqual(visible(fresh));
    expect(await countRows(t.db)).toEqual(before);
    expect(await hasAddressRow(t.db, address)).toBe(false);
  });

  test('TC-097 使用中のメールアドレスでは、登録の行も住所の行もできず、選んだ住所は空いたまま残る', async () => {
    const verified = await ownerEmail(t, ADDRESS_POOL[9431]!, true);
    const unverified = await ownerEmail(t, ADDRESS_POOL[9432]!, false);
    const before = await countAllPublicTables(t.db);
    const a1 = ADDRESS_POOL[9433]!;
    const a2 = ADDRESS_POOL[9434]!;
    expect((await postRegistration(t, registrationBody(a1, { email: verified }))).statusCode).toBe(201);
    expect((await postRegistration(t, registrationBody(a2, { email: unverified }))).statusCode).toBe(201);
    // rate_limit_buckets のほかの表は増えない（流量の制限の数えは要求ごとに書く）。
    const after = await countAllPublicTables(t.db);
    const { rate_limit_buckets: _b1, ...restBefore } = before;
    const { rate_limit_buckets: _b2, ...restAfter } = after;
    expect(restAfter).toEqual(restBefore);
    expect(await hasAddressRow(t.db, a1)).toBe(false);
    expect(await hasAddressRow(t.db, a2)).toBe(false);
    // 押さえていないので、別の新しいメールアドレスでその住所に登録できる。
    expect((await postRegistration(t, registrationBody(a1))).statusCode).toBe(201);
    expect(await residentAt(t.db, a1)).toEqual(expect.any(String));
  });

  test('TC-097 400 と 409 はメールアドレスの確かめより先に決まり、使用中かどうかで変わらない', async () => {
    const email = await ownerEmail(t, ADDRESS_POOL[9441]!, true);
    // 400: 本文が正しくなければ、使用中のメールアドレスでも使われていないメールアドレスでも同じ 400。
    const badInUse = await postRegistration(t, registrationBody(ADDRESS_POOL[9442]!, { email, birthday: '02-30' }));
    const badFresh = await postRegistration(t, registrationBody(ADDRESS_POOL[9443]!, { birthday: '02-30' }));
    expect(badInUse.statusCode).toBe(400);
    expect((badInUse.json() as { error: { code: string } }).error.code).toBe('validation_failed');
    expect(visible(badInUse)).toEqual(visible(badFresh));
    // 409: 住所が使われていれば、使用中のメールアドレスでも使われていないメールアドレスでも同じ 409。
    const taken = ADDRESS_POOL[9441]!;
    const conflictInUse = await postRegistration(t, registrationBody(taken, { email }));
    const conflictFresh = await postRegistration(t, registrationBody(taken));
    expect(conflictInUse.statusCode).toBe(409);
    expect(visible(conflictInUse)).toEqual(visible(conflictFresh));
  });

  test('TC-097 使用中のメールアドレスの要求も同じ IP の 1 時間 3 回に数えられ、4 回目は同じ本文の 429 で Retry-After がない', async () => {
    const email = await ownerEmail(t, ADDRESS_POOL[9451]!, true);
    const ip = newTestIp();
    // 使用中 2 回 + 新しい 1 回 = 3 回で上限。
    expect((await postRegistration(t, registrationBody(ADDRESS_POOL[9452]!, { email }), ip)).statusCode).toBe(201);
    expect((await postRegistration(t, registrationBody(ADDRESS_POOL[9453]!, { email }), ip)).statusCode).toBe(201);
    expect((await postRegistration(t, registrationBody(ADDRESS_POOL[9454]!), ip)).statusCode).toBe(201);

    const before = await countRows(t.db);
    const limitedInUse = await postRegistration(t, registrationBody(ADDRESS_POOL[9455]!, { email }), ip);
    const limitedFresh = await postRegistration(t, registrationBody(ADDRESS_POOL[9456]!), ip);
    for (const res of [limitedInUse, limitedFresh]) {
      expect(res.statusCode).toBe(429);
      expect(res.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(res.headers['retry-after']).toBeUndefined();
    }
    expect(visible(limitedInUse)).toEqual(visible(limitedFresh));
    expect(await countRows(t.db)).toEqual(before);
    expect(await hasAddressRow(t.db, ADDRESS_POOL[9456]!)).toBe(false);
  });

  test('TC-097 使用中のメールアドレスの要求も 1 日 10 回に数えられ、1 時間の窓が変われば 201、1 日の窓が変われば 201 に戻る', async () => {
    // 時計を進めるので、このテストだけのアプリ（ほかのテストの時計と数えに響かない）。
    const own = await buildTestApp();
    try {
      const email = await ownerEmail(own, ADDRESS_POOL[9461]!, true);
      const ip = newTestIp();
      let n = 0;
      const post = (inUse: boolean): Promise<LightMyRequestResponse> => {
        n += 1;
        const address = ADDRESS_POOL[9470 + n]!;
        return postRegistration(own, inUse ? registrationBody(address, { email }) : registrationBody(address), ip);
      };
      // 1 時間目: 使用中 3 回で 1 時間の上限。4 回目は 429。
      for (let i = 0; i < 3; i++) expect((await post(true)).statusCode).toBe(201);
      expect((await post(true)).statusCode).toBe(429);
      // 1 時間の窓が変われば（同じ UTC の日）201 に戻る。429 も数えに入るので、1 日の数えは 4 + 3 + 3 = 10。
      own.clock.advance(HOUR);
      for (let i = 0; i < 3; i++) expect((await post(true)).statusCode).toBe(201);
      own.clock.advance(HOUR);
      expect((await post(false)).statusCode).toBe(201);
      expect((await post(true)).statusCode).toBe(201);
      expect((await post(true)).statusCode).toBe(201);
      // 4 時間目の最初の要求は 1 日の 11 回目: 1 時間の数えは 1 でも 429。
      own.clock.advance(HOUR);
      const limited = await post(true);
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(limited.headers['retry-after']).toBeUndefined();
      // 1 日の窓が変われば 201 に戻る。
      own.clock.advance(DAY);
      expect((await post(true)).statusCode).toBe(201);
    } finally {
      await own.close();
    }
  });
});
