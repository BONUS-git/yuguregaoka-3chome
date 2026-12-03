import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, getMe, getProfile, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-012（FR-009）: ニックネームなしで登録でき、プロフィールでは null。PATCH /me で付けられ、null に戻せる（YGO-110）。
// 値はどれも偽物。ネットワークは使わない（メールはモックだけ）。

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM pgboss.job');
  t.clock.set(TEST_START);
  mail.clear();
});

describe('TC-012 ニックネームは任意（登録で省ける・PATCH /me で付ける・null に戻す）', () => {
  test('TC-012 ニックネームなしで登録すると、プロフィールと GET /me で null', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[501]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[502]!);
    expect(Object.hasOwn(b.body, 'nickname')).toBe(false);
    expect((await getProfile(t, ADDRESS_POOL[502]!, a.cookie)).json()).toEqual({
      address: ADDRESS_POOL[502]!,
      nickname: null,
      bio: null,
    });
    expect((await getMe(t, b.cookie)).json()).toMatchObject({ nickname: null });
  });

  test('TC-012 PATCH /me でニックネームを付け、null に戻せる。自己紹介は変わらない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[503]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[504]!);
    expect((await patchMe(t, { bio: '角の家です。' }, b.cookie)).statusCode).toBe(200);

    const set = await patchMe(t, { nickname: 'ゆうぐれ' }, b.cookie);
    expect(set.statusCode).toBe(200);
    expect(set.json()).toEqual({ address: ADDRESS_POOL[504]!, nickname: 'ゆうぐれ', bio: '角の家です。' });
    expect((await getProfile(t, ADDRESS_POOL[504]!, a.cookie)).json()).toEqual({
      address: ADDRESS_POOL[504]!,
      nickname: 'ゆうぐれ',
      bio: '角の家です。',
    });

    const cleared = await patchMe(t, { nickname: null }, b.cookie);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toEqual({ address: ADDRESS_POOL[504]!, nickname: null, bio: '角の家です。' });
    expect((await getProfile(t, ADDRESS_POOL[504]!, a.cookie)).json()).toEqual({
      address: ADDRESS_POOL[504]!,
      nickname: null,
      bio: '角の家です。',
    });
    const row = await t.db.query<{ nickname: string | null }>(
      `SELECT r.nickname FROM residents r JOIN tenancies t ON t.resident_id = r.id AND t.is_current
         JOIN addresses a ON a.id = t.address_id WHERE a.address_text = $1`,
      [ADDRESS_POOL[504]!],
    );
    expect(row.rows).toEqual([{ nickname: null }]);
  });

  test('TC-012 ほかの住民のニックネームは変わらない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[505]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[506]!);
    expect((await patchMe(t, { nickname: '坂の上' }, a.cookie)).statusCode).toBe(200);
    expect((await getMe(t, b.cookie)).json()).toMatchObject({ address: ADDRESS_POOL[506]!, nickname: null });
  });
});
