import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import {
  INTERNAL_BODY,
  REAUTHENTICATION_REQUIRED_BODY,
  SESSION_REQUIRED_BODY,
  VALIDATION_FAILED_BODY,
} from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE, createRateLimiter } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  fakeSecret,
  fakeWebKeys,
  mailJobs,
  newEmail,
  newPassword,
  newTestIp,
} from './helpers/app.js';
import { browserHeaders } from './helpers/csrf.js';
import { residentAt } from './helpers/registrations.js';
import { sessionCountOf } from './helpers/sessions.js';
import { type VerifiedRegistration, buildTestWorker, patchMe, putMe, registerVerifyLogin } from './helpers/verified.js';

// TC-084（FR-092）: メールアドレスとパスワードの変更の経路の守り（YGO-124、security.md §3.4・§3.5・§6.1、environment.md §8.1、
// ADR-0088 の D3・ADR-0116 の D5、api.md §7 F-02）。
// - 確かめる順は 認証 → 流量の制限 → 再認証 → 本文。Cookie がない・壊れたは本文によらず 401 `unauthenticated` で数えない。
//   再認証が古ければ、本文が違っても 401 `reauthentication_required`。
// - PUT /me/email の住民ごと 3 回／1 時間は、読めない本文・JSON でない Content-Type・400 の要求・再認証の古い要求も数え、
//   4 回目は正しい本文でも 429 で、トークンの行も J18 も作らない。
// - PUT /me/password は表にない経路の既定の行（住民ごと 300 回／5 分、ほかの表にない経路と合わせて数える）。超えたら 429 で何も変えない。
// - 本文の形が違えば 400 `validation_failed` で何も変えない。
// - DB・流量の制限・鍵・積む口・トークンの署名鍵（web だけが持つ）が欠けたアプリでは 500 `internal`。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。

const MINUTE = 60 * 1000;
const start = new Date(TEST_START).getTime();
const RATE_LIMITED_BODY = { error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } };
const FAKE_COOKIE = `__Host-session=${'A'.repeat(43)}`;
const BAD_COOKIES = [undefined, FAKE_COOKIE, '__Host-session=short'];
const PATHS = ['/api/v1/me/email', '/api/v1/me/password'] as const;

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 1500;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

beforeEach(async () => {
  t.clock.set(TEST_START);
  mail.clear();
});

type Resident = VerifiedRegistration & { residentId: string };

async function resident(): Promise<Resident> {
  const address = ADDRESS_POOL[poolIndex++]!;
  const v = await registerVerifyLogin(t, worker, mail, address);
  await t.db.query('DELETE FROM pgboss.job');
  await t.db.query('DELETE FROM rate_limit_buckets');
  return { ...v, residentId: (await residentAt(t.db, address))! };
}

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

/** 住民の変わりうる値（資格・トークンの行・セッションの数・積んだジョブの数）。 */
async function state(residentId: string): Promise<Record<string, unknown>> {
  const c = await t.db.query('SELECT email_hmac, password_hash FROM credentials WHERE resident_id = $1', [residentId]);
  const tokens = await t.db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM auth_tokens WHERE resident_id = $1 AND purpose = 'email_change'`,
    [residentId],
  );
  return {
    credentials: c.rows[0],
    tokens: tokens.rows[0]!.n,
    sessions: await sessionCountOf(t.db, residentId),
    jobs: (await mailJobs(t.db)).length,
  };
}

function expectRateLimited(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual(RATE_LIMITED_BODY);
}

function expectValidationFailed(res: LightMyRequestResponse, label: string): void {
  expect(res.statusCode, label).toBe(400);
  expect(res.body).toBe(VALIDATION_FAILED_BODY);
}

describe('TC-084 PUT /api/v1/me/email・PUT /api/v1/me/password の守り', () => {
  test('TC-084 Cookie がない・壊れた・切れたは本文によらず 401 unauthenticated で、流量の制限に数えない', async () => {
    const a = await resident();
    for (const path of PATHS) {
      for (const cookie of BAD_COOKIES) {
        for (const payload of [{ email: newEmail(), password: newPassword() }, '{not json', {}]) {
          const res = await putMe(t, path, payload, cookie);
          expect(res.statusCode).toBe(401);
          expect(res.body).toBe(SESSION_REQUIRED_BODY);
        }
      }
    }
    // 発行から 90 日で切れたセッションも同じ 401 で数えない。
    t.clock.set(new Date(start + 90 * 24 * 60 * MINUTE));
    for (const path of PATHS) {
      const res = await putMe(t, path, { email: newEmail(), password: newPassword() }, a.cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_REQUIRED_BODY);
    }
    expect(await bucketCount()).toBe(0);
  });

  test('TC-084 PUT /me/email: 読めない本文・JSON でない Content-Type・400 の要求も数え、4 回目は正しい本文でも 429 で何も作らない', async () => {
    const a = await resident();
    expectValidationFailed(await putMe(t, '/api/v1/me/email', '{not json', a.cookie), '読めない本文');
    expectValidationFailed(
      await putMe(t, '/api/v1/me/email', JSON.stringify({ email: newEmail() }), a.cookie, 'text/plain'),
      'text/plain',
    );
    expectValidationFailed(await putMe(t, '/api/v1/me/email', { email: 'not-an-address' }, a.cookie), '形の違うアドレス');
    const before = await state(a.residentId);
    expectRateLimited(await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie));
    expect(await state(a.residentId)).toEqual(before);
    expect(before.tokens).toBe(0);
    expect(before.jobs).toBe(0);
  });

  test('TC-084 PUT /me/email: 再認証が古ければ本文が違っても 401 reauthentication_required で、それも数えて 4 回目は 429', async () => {
    const a = await resident();
    t.clock.set(new Date(start + 10 * MINUTE));
    for (const payload of ['{not json', { email: 'not-an-address' }, { email: newEmail() }]) {
      const res = await putMe(t, '/api/v1/me/email', payload, a.cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    }
    expectRateLimited(await putMe(t, '/api/v1/me/email', { email: newEmail() }, a.cookie));
    expect((await state(a.residentId)).tokens).toBe(0);
  });

  test('TC-084 PUT /me/password: 再認証が古ければ本文が違っても 401 reauthentication_required で何も変えない', async () => {
    const a = await resident();
    const before = await state(a.residentId);
    t.clock.set(new Date(start + 10 * MINUTE));
    for (const payload of ['{not json', { password: 'short' }, { password: newPassword() }]) {
      const res = await putMe(t, '/api/v1/me/password', payload, a.cookie);
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    }
    expect(await state(a.residentId)).toEqual(before);
  });

  test('TC-084 本文の形が違えば 400 validation_failed で何も変えない', async () => {
    const a = await resident();
    const before = await state(a.residentId);
    const emailBodies: unknown[] = [
      '[]',
      '"x"',
      'null',
      {},
      { email: 1 },
      { email: [newEmail()] },
      { email: '' },
      { email: 'a b@example.com' },
      { email: `${'a'.repeat(250)}@example.com` },
      { mail: newEmail() },
    ];
    for (const body of emailBodies) {
      // 住民ごと 3 回／1 時間に当たらないよう、1 回ごとに数えを消す。
      await t.db.query('DELETE FROM rate_limit_buckets');
      expectValidationFailed(await putMe(t, '/api/v1/me/email', body, a.cookie), JSON.stringify(body));
    }
    const passwordBodies: unknown[] = ['[]', '"x"', 'null', {}, { password: 123456789012 }, { password: null }, { pass: newPassword() }];
    for (const body of passwordBodies) {
      expectValidationFailed(await putMe(t, '/api/v1/me/password', body, a.cookie), JSON.stringify(body));
    }
    expect(await state(a.residentId)).toEqual(before);
  });

  test(
    'TC-084 PUT /me/password: 既定の規則（住民ごと 300 回／5 分）を使い切ったあとは 429 で何も変えず、窓が変われば戻る',
    async () => {
      const a = await resident();
      // 既定の規則は表にない経路をすべて合わせて数える。PATCH /api/v1/me の 400 で 300 回使う。
      for (let i = 1; i <= 300; i++) {
        expect((await patchMe(t, {}, a.cookie)).statusCode, `${i} 回目`).toBe(400);
      }
      const before = await state(a.residentId);
      expectRateLimited(await putMe(t, '/api/v1/me/password', { password: newPassword() }, a.cookie));
      expect(await state(a.residentId)).toEqual(before);

      // 窓が変われば戻る（5 分なので再認証の 10 分の中）。
      t.clock.set(new Date(start + 5 * MINUTE));
      expect((await putMe(t, '/api/v1/me/password', { password: newPassword() }, a.cookie)).statusCode).toBe(204);
    },
    120_000,
  );

  test('TC-084 DB・流量の制限・鍵・積む口・署名鍵が欠けたアプリでは 500 internal で何も作らない（署名鍵は web だけが持つ、environment.md §8.1）', async () => {
    const a = await resident();
    const clock = new FakeClock(TEST_START);
    const rateLimiter = createRateLimiter({ db: t.db, clock, hmacKey: fakeSecret('rate_limit_hmac') });
    const keys = fakeWebKeys();
    const resetTokenSigningKey = fakeSecret('reset_token_signing');
    const enqueue = async () => null;
    const full = { clock, db: t.db, keys, rateLimiter, enqueue, resetTokenSigningKey };
    const emailApps = [
      buildApp({ ...full, db: undefined }),
      buildApp({ ...full, rateLimiter: undefined }),
      buildApp({ ...full, keys: undefined }),
      buildApp({ ...full, enqueue: undefined }),
      buildApp({ ...full, resetTokenSigningKey: undefined }),
    ];
    const passwordApps = [buildApp({ ...full, db: undefined }), buildApp({ ...full, rateLimiter: undefined })];
    const verificationApps = [buildApp({ ...full, keys: undefined }), buildApp({ ...full, enqueue: undefined })];
    const before = await state(a.residentId);
    try {
      const cases: [typeof emailApps, string, object][] = [
        [emailApps, '/api/v1/me/email', { email: newEmail() }],
        [passwordApps, '/api/v1/me/password', { password: newPassword() }],
      ];
      for (const [apps, url, payload] of cases) {
        for (const app of apps) {
          await t.db.query('DELETE FROM rate_limit_buckets');
          const res = await app.inject({ method: 'PUT', url, payload, headers: browserHeaders(a.cookie), remoteAddress: newTestIp() });
          expect(res.statusCode, url).toBe(500);
          expect(res.body).toBe(INTERNAL_BODY);
        }
      }
      // 確認の経路も、email_change のトークンを扱う鍵と積む口がなければ 500。
      for (const app of verificationApps) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/email-verifications',
          payload: { token: 'A'.repeat(43) },
          remoteAddress: newTestIp(),
        });
        expect(res.statusCode).toBe(500);
        expect(res.body).toBe(INTERNAL_BODY);
      }
      expect(await state(a.residentId)).toEqual(before);
    } finally {
      await Promise.all([...emailApps, ...passwordApps, ...verificationApps].map((app) => app.close()));
    }
  });
});
