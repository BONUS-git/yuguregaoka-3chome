import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { requestEmailChange } from '../src/domain/auth/email-change.js';
import type { Enqueue } from '../src/jobs/enqueue.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  fakeWebKeys,
  mailJobs,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { countAllPublicTables, hasAddressRow, residentAt, rowsOfResident } from './helpers/registrations.js';

// TC-086（FR-092・FR-010、API）: HMAC の鍵の入れ替えのあいだ、登録の重複の確かめと期限切れの登録の照合とメールアドレスの
// 変更の使用中の確かめが、鍵輪のすべての版の (版, 値) の組で引く（db.md §2・environment.md §8.3、YGO-138）。
// 同じ DB に 2 つのアプリをつなぐ。old は HMAC の鍵輪が版 1 だけ、rotating は版 1・2 で今は版 2。偽の鍵は項目の文字列の
// SHA-256 なので、版 1 の鍵はどちらのアプリでも同じ。値は偽物（example.com、偽の鍵の接頭辞）。
// 持ち主への知らせ（J18 registration_attempt_notice）の数は TC-027（YGO-141）で確かめるので、ここでは数えない。

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const start = new Date(TEST_START).getTime();
const at = (ms: number): Date => new Date(start + ms);

let old: TestApp;
let rotating: TestApp;

beforeAll(async () => {
  old = await buildTestApp({ keys: fakeWebKeys({ hmacVersions: [1], hmacCurrent: 1 }) });
  rotating = await buildTestApp({ keys: fakeWebKeys({ hmacVersions: [1, 2], hmacCurrent: 2 }) });
});

afterAll(async () => {
  await old.close();
  await rotating.close();
});

beforeEach(() => {
  old.clock.set(TEST_START);
  rotating.clock.set(TEST_START);
});

async function hmacVersionOf(residentId: string): Promise<number> {
  const r = await old.db.query<{ v: number }>('SELECT email_hmac_key_version AS v FROM credentials WHERE resident_id = $1', [
    residentId,
  ]);
  return r.rows[0]!.v;
}

/** 版 1 の鍵で登録した住民を作り、その ID と本文を返す。 */
async function registerWithV1(address: string): Promise<{ residentId: string; email: string }> {
  const body = registrationBody(address);
  const res = await postRegistration(old, body);
  expect(res.statusCode).toBe(201);
  const residentId = (await residentAt(old.db, address))!;
  expect(residentId).toEqual(expect.any(String));
  expect(await hmacVersionOf(residentId)).toBe(1);
  return { residentId, email: body.email };
}

/** public のすべての表の行数。流量の制限の数え（rate_limit_buckets）は要求のたびに増えるので除く。 */
async function tablesExceptRateLimit(): Promise<Record<string, number>> {
  const { rate_limit_buckets: _ignored, ...rest } = await countAllPublicTables(rotating.db);
  return rest;
}

/** 版 2 で同じアドレス（大文字の形）を別の住所に登録し、何も作られず新しい登録と同じ応答になることを確かめる。 */
async function expectInUse(email: string, address: string, fresh: string): Promise<void> {
  // 比べる相手: 使われていないアドレスの新しい登録の応答。
  const ref = await postRegistration(rotating, registrationBody(fresh));
  expect(ref.statusCode).toBe(201);

  const tables = await tablesExceptRateLimit();
  const jobs = (await mailJobs(rotating.db)).filter((j) => j.data.kind === 'email_verification').length;
  const res = await postRegistration(rotating, registrationBody(address, { email: email.toUpperCase() }));
  expect(res.statusCode).toBe(ref.statusCode);
  expect(res.body).toBe(ref.body);
  expect(res.headers['content-type']).toBe(ref.headers['content-type']);
  expect(res.headers['set-cookie']).toBeUndefined();
  expect(await tablesExceptRateLimit()).toEqual(tables);
  expect(await hasAddressRow(rotating.db, address)).toBe(false);
  expect((await mailJobs(rotating.db)).filter((j) => j.data.kind === 'email_verification').length).toBe(jobs);
}

describe('TC-086 HMAC の鍵の入れ替えのあいだ、前の版で入ったメールアドレスを使用中として扱う', () => {
  test('TC-086 版 1 の確認が済まない登録（24 時間の中）と同じアドレスの登録は、新しい登録と同じ 201 で何も作らない', async () => {
    const { email } = await registerWithV1(ADDRESS_POOL[1101]!);
    rotating.clock.set(at(DAY - MINUTE));
    await expectInUse(email, ADDRESS_POOL[1102]!, ADDRESS_POOL[1103]!);
  });

  test('TC-086 版 1 の確認済みの住民と同じアドレスの登録は、新しい登録と同じ 201 で何も作らない', async () => {
    const { residentId, email } = await registerWithV1(ADDRESS_POOL[1201]!);
    await old.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [residentId, at(MINUTE)]);
    rotating.clock.set(at(2 * DAY));
    await expectInUse(email, ADDRESS_POOL[1202]!, ADDRESS_POOL[1203]!);
    expect((await rowsOfResident(rotating.db, residentId)).credentials).toBe(1);
  });

  test('TC-086 版 1 の確認が済まない登録が 24 時間 1 分を過ぎていれば、古い行を消して版 2 で新しい登録になる', async () => {
    const first = ADDRESS_POOL[1301]!;
    const second = ADDRESS_POOL[1302]!;
    const { residentId, email } = await registerWithV1(first);

    rotating.clock.set(at(DAY + MINUTE));
    const res = await postRegistration(rotating, registrationBody(second, { email }));
    expect(res.statusCode).toBe(201);
    expect(await rowsOfResident(rotating.db, residentId)).toEqual({
      residents: 0,
      credentials: 0,
      tenancies: 0,
      addresses: 0,
      auth_tokens: 0,
    });
    expect(await hasAddressRow(rotating.db, first)).toBe(false);
    const fresh = (await residentAt(rotating.db, second))!;
    expect(fresh).toEqual(expect.any(String));
    expect(await hmacVersionOf(fresh)).toBe(2);
  });

  test('TC-086 版 1 の住民のアドレスへのメールアドレスの変更の要求は、email_change の行を作らない', async () => {
    const { email } = await registerWithV1(ADDRESS_POOL[1401]!);
    const requesterAddress = ADDRESS_POOL[1402]!;
    expect((await postRegistration(rotating, registrationBody(requesterAddress))).statusCode).toBe(201);
    const requester = (await residentAt(rotating.db, requesterAddress))!;
    expect(await hmacVersionOf(requester)).toBe(2);

    // 使用中なら積まない。使用中と見なさずに積もうとすれば、ここで投げてテストが落ちる。
    const enqueue: Enqueue = async () => {
      throw new Error('使用中のアドレスでジョブを積んだ');
    };
    const result = await requestEmailChange(
      {
        db: rotating.db,
        keys: rotating.keys,
        clock: rotating.clock,
        enqueue,
        resetTokenSigningKey: rotating.resetTokenSigningKey,
      },
      requester,
      email.toUpperCase(),
    );
    expect(result).toEqual({ kind: 'accepted' });
    const r = await rotating.db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM auth_tokens WHERE resident_id = $1 AND purpose = 'email_change'`,
      [requester],
    );
    expect(r.rows[0]!.n).toBe(0);
  });
});
