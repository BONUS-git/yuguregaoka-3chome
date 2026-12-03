import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, getMe, getProfile, patchMe, registerVerifyLogin } from './helpers/verified.js';

// TC-009（FR-008）: プロフィールの項目は address・nickname・bio だけで、顔写真がなくても登録と更新ができる（YGO-110）。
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

describe('TC-009 プロフィールの項目（GET /api/v1/profiles/{address}）', () => {
  test('TC-009 ほかの住民のプロフィールの項目はちょうど address・bio・nickname の 3 つ（写真・年齢・誕生日・ID なし）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[201]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[202]!);

    const res = await getProfile(t, ADDRESS_POOL[202]!, a.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['address', 'bio', 'nickname']);
    expect(body).toEqual({ address: ADDRESS_POOL[202]!, nickname: null, bio: null });
    expect(b.registration.statusCode).toBe(201);
  });

  test('TC-009 顔写真なしで登録でき、ニックネームと自己紹介を更新すると、ほかの住民のプロフィールに 3 つの項目だけで出る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[203]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[204]!);
    // 登録の本文に写真の項目はない。
    expect(Object.keys(b.body).sort()).toEqual(['address', 'age', 'birthday', 'email', 'password']);

    const patched = await patchMe(t, { nickname: '夕焼けの散歩人', bio: '坂の上に住んでいます。\n手紙を待っています。' }, b.cookie);
    expect(patched.statusCode).toBe(200);
    expect(patched.headers['cache-control']).toBe('no-store');
    expect(patched.json()).toEqual({
      address: ADDRESS_POOL[204]!,
      nickname: '夕焼けの散歩人',
      bio: '坂の上に住んでいます。\n手紙を待っています。',
    });

    const res = await getProfile(t, ADDRESS_POOL[204]!, a.cookie);
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['address', 'bio', 'nickname']);
    expect(body).toEqual({
      address: ADDRESS_POOL[204]!,
      nickname: '夕焼けの散歩人',
      bio: '坂の上に住んでいます。\n手紙を待っています。',
    });
  });

  test('TC-009 写真の項目は PATCH /me で受け取らず 400 で何も変えない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[205]!);
    for (const payload of [{ photo: 'example.png' }, { nickname: '夕暮れ', photo: null }]) {
      const res = await patchMe(t, payload, a.cookie);
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
    expect((await getMe(t, a.cookie)).json()).toMatchObject({ nickname: null, bio: null });
  });

  test('TC-009 本人の住所のプロフィールも 200 で同じ 3 つの項目', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[206]!);
    expect((await patchMe(t, { bio: '本人の自己紹介です。' }, a.cookie)).statusCode).toBe(200);
    const res = await getProfile(t, ADDRESS_POOL[206]!, a.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ address: ADDRESS_POOL[206]!, nickname: null, bio: '本人の自己紹介です。' });
  });
});
