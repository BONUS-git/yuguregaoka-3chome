import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { INTERNAL_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE, createRateLimiter } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import {
  type RegistrationBody,
  TEST_START,
  type TestApp,
  buildTestApp,
  fakeSecret,
  newPassword,
  newTestIp,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';
import {
  buildTestWorker,
  login,
  postAuthRequest,
  postPasswordReset,
  registerVerifyLogin,
  resetLinkToken,
} from './helpers/verified.js';

// TC-082（FR-092）: 再設定の完了の経路の守り（security.md §3.5・§6.1、environment.md §8.1、ADR-0088 の D3、api.md §7 F-02、YGO-121）。
// - IP ごとの規則（20 回／1 時間）: 読めない本文・JSON でない Content-Type・400 の要求も数え、21 回目は正しいトークンでも
//   429 `rate_limited` で何も変わらない。別の IP からは同じトークンで 204、窓が変われば元の IP でも戻る。
// - 本文の形が違えば 400 `validation_failed` で何も変えない。
// - DB・流量の制限・トークンの署名鍵（web だけが持つ）が欠けたアプリでは 500 `internal`。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。

const HOUR = 60 * 60 * 1000;
const start = new Date(TEST_START).getTime();
const RATE_LIMITED_BODY = { error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } };

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 600;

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

/** 確認済みの住民と、その住民の使っていない再設定のトークン。 */
async function residentWithToken(): Promise<{ body: RegistrationBody; residentId: string; token: string }> {
  const address = ADDRESS_POOL[poolIndex++]!;
  const v = await registerVerifyLogin(t, worker, mail, address);
  mail.clear();
  expect((await postAuthRequest(t, '/api/v1/password-reset-requests', { email: v.body.email })).statusCode).toBe(202);
  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === v.body.email);
  expect(sent).toHaveLength(1);
  return {
    body: v.body,
    residentId: (await residentAt(t.db, address))!,
    token: resetLinkToken(sent[0]!.text),
  };
}

async function state(residentId: string): Promise<{ hash: string; sessions: number; used: number }> {
  const r = await t.db.query<{ hash: string; sessions: number; used: number }>(
    `SELECT (SELECT password_hash FROM credentials WHERE resident_id = $1) AS hash,
            (SELECT count(*)::int FROM sessions WHERE resident_id = $1) AS sessions,
            (SELECT count(*)::int FROM auth_tokens
              WHERE resident_id = $1 AND purpose = 'password_reset' AND used_at IS NOT NULL) AS used`,
    [residentId],
  );
  return r.rows[0]!;
}

function postRaw(raw: string, contentType: string, ip: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/password-resets',
    payload: raw,
    headers: { 'content-type': contentType },
    remoteAddress: ip,
  });
}

function expectRateLimited(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual(RATE_LIMITED_BODY);
}

function expectValidationFailed(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(400);
  expect(res.body).toBe(VALIDATION_FAILED_BODY);
}

describe('TC-082 POST /api/v1/password-resets の守り', () => {
  test('TC-082 IP ごとの規則: 読めない本文・JSON でない Content-Type・400 の要求も数え、21 回目は正しいトークンでも 429 で何も変わらない', async () => {
    const r = await residentWithToken();
    const ip = newTestIp();
    expectValidationFailed(await postRaw('{', 'application/json', ip));
    expectValidationFailed(await postRaw(JSON.stringify({ token: r.token, password: newPassword() }), 'text/plain', ip));
    expectValidationFailed(await postPasswordReset(t, {}, ip));
    for (let i = 4; i <= 20; i++) {
      expect((await postPasswordReset(t, { token: 'A'.repeat(43), password: newPassword() }, ip)).statusCode, `${i} 回目`).toBe(400);
    }
    const before = await state(r.residentId);
    expectRateLimited(await postPasswordReset(t, { token: r.token, password: newPassword() }, ip));
    expectRateLimited(await postRaw('{', 'application/json', ip));
    expect(await state(r.residentId)).toEqual(before);
    expect(before.used).toBe(0);
    expect(before.sessions).toBe(1);

    // 別の IP からは同じトークンで通る。
    const password = newPassword();
    expect((await postPasswordReset(t, { token: r.token, password }, newTestIp())).statusCode).toBe(204);
    expect((await login(t, { ...r.body, password })).statusCode).toBe(200);

    // 窓が変われば元の IP でも戻る（トークンは窓が変わったあとに発行する）。
    t.clock.set(new Date(start + HOUR));
    const r2 = await residentWithToken();
    expect((await postPasswordReset(t, { token: r2.token, password: newPassword() }, ip)).statusCode).toBe(204);
  });

  test('TC-082 本文の形が違えば 400 validation_failed で何も変わらない', async () => {
    const r = await residentWithToken();
    const before = await state(r.residentId);
    const password = newPassword();
    const bodies: unknown[] = [
      '[]',
      '"token"',
      'null',
      {},
      { token: r.token },
      { password },
      { token: 1, password },
      { token: [r.token], password },
      { token: r.token, password: 123456789012 },
      { token: r.token, password: null },
    ];
    for (const body of bodies) {
      expectValidationFailed(await postPasswordReset(t, body));
    }
    expect(await state(r.residentId)).toEqual(before);
    expect((await postPasswordReset(t, { token: r.token, password })).statusCode).toBe(204);
  });

  test('TC-082 DB・流量の制限・署名鍵が欠けたアプリでは 500 internal（署名鍵は web だけが持つ、environment.md §8.1）', async () => {
    const clock = new FakeClock(TEST_START);
    const rateLimiter = createRateLimiter({ db: t.db, clock, hmacKey: fakeSecret('rate_limit_hmac') });
    const resetTokenSigningKey = fakeSecret('reset_token_signing');
    const apps = [
      buildApp({ clock, rateLimiter, resetTokenSigningKey }),
      buildApp({ clock, db: t.db, resetTokenSigningKey }),
      buildApp({ clock, db: t.db, rateLimiter }),
    ];
    try {
      for (const app of apps) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/password-resets',
          payload: { token: 'A'.repeat(43), password: newPassword() },
          remoteAddress: newTestIp(),
        });
        expect(res.statusCode).toBe(500);
        expect(res.body).toBe(INTERNAL_BODY);
      }
    } finally {
      await Promise.all(apps.map((a) => a.close()));
    }
  });
});
