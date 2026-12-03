// 確認まで済ませた登録のテストの補助（YGO-098）。TC-020 と同じ形で、登録 → J18 を worker で動かす →
// モックのメールのアダプタが受けたリンクのトークンで確認 → ログインを順に動かす。
// 値はどれも偽物（example.com・example.invalid・偽の鍵の接頭辞）。ネットワークは使わない（メールはモックだけ）。
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import { FAKE_KEY_PREFIX } from '../../src/adapters/keys/index.js';
import type { MockMailAdapter } from '../../src/adapters/mail/index.js';
import { M1_HANDLERS } from '../../src/jobs/handlers/index.js';
import { buildWorker, type Worker } from '../../src/worker.js';
import { type RegistrationBody, type TestApp, newTestIp, postRegistration, registrationBody } from './app.js';

export const TEST_BASE_URL = 'https://town.example.invalid';

/** テストの app と同じ偽の鍵輪・偽の時計の worker（supervise なし）。 */
export async function buildTestWorker(t: TestApp): Promise<{ worker: Worker; mail: MockMailAdapter }> {
  const worker = await buildWorker({
    env: {
      APP_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      LETTER_KEYRING: [FAKE_KEY_PREFIX, 'letter', '1'].join(':'),
      LETTER_KEY_CURRENT_VERSION: '1',
      EMAIL_KEYRING: [FAKE_KEY_PREFIX, 'email', '1'].join(':'),
      EMAIL_KEY_CURRENT_VERSION: '1',
      PUBLIC_BASE_URL: TEST_BASE_URL,
    },
    handlers: M1_HANDLERS,
    clock: t.clock,
    supervise: false,
  });
  return { worker, mail: worker.deps.mail as MockMailAdapter };
}

/** 確認のメールの本文から、リンクのトークンを取り出す。 */
export function linkToken(text: string): string {
  const m = /^https:\/\/town\.example\.invalid\/verify-email#token=([A-Za-z0-9_-]{43})$/m.exec(text);
  expect(m).not.toBeNull();
  return m![1]!;
}

/** 再設定のメールの本文から、リンクのトークンを取り出す（YGO-120）。 */
export function resetLinkToken(text: string): string {
  const m = /^https:\/\/town\.example\.invalid\/reset-password#token=([A-Za-z0-9_-]{43})$/m.exec(text);
  expect(m).not.toBeNull();
  return m![1]!;
}

/** 確認のメールの送り直し・再設定の依頼を送る（YGO-120）。ip を省くと毎回別の IP。 */
export function postAuthRequest(
  t: TestApp,
  path: '/api/v1/email-verification-requests' | '/api/v1/password-reset-requests',
  payload: unknown,
  ip: string = newTestIp(),
): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: path,
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json' },
    remoteAddress: ip,
  });
}

/** 再設定の完了を送る（YGO-121）。payload が文字列ならそのまま送る。ip を省くと毎回別の IP。 */
export function postPasswordReset(
  t: TestApp,
  payload: unknown,
  ip: string = newTestIp(),
): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/password-resets',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json' },
    remoteAddress: ip,
  });
}

/** Set-Cookie から `__Host-session=…` の組（要求の Cookie のヘッダに使う形）を取り出す。 */
export function sessionCookieOf(res: LightMyRequestResponse): string {
  const raw = res.headers['set-cookie'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  expect(typeof value).toBe('string');
  return value!.split(';')[0]!;
}

export function login(t: TestApp, body: RegistrationBody): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { email: body.email, password: body.password },
    remoteAddress: newTestIp(),
  });
}

export function verify(t: TestApp, token: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/email-verifications',
    payload: { token },
    remoteAddress: newTestIp(),
  });
}

/** GET /api/v1/me。cookie を省くと Cookie のヘッダなし。 */
export function getMe(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'GET',
    url: '/api/v1/me',
    headers: cookie === undefined ? {} : { cookie },
    remoteAddress: newTestIp(),
  });
}

/** GET /api/v1/profiles/{address}（YGO-110）。住所は URL の符号化をして送る。cookie を省くと Cookie のヘッダなし。 */
export function getProfile(t: TestApp, address: string, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'GET',
    url: `/api/v1/profiles/${encodeURIComponent(address)}`,
    headers: cookie === undefined ? {} : { cookie },
    remoteAddress: newTestIp(),
  });
}

/**
 * PATCH /api/v1/me（YGO-110）。payload が文字列ならそのまま送り、Content-Type は application/json。
 * cookie を省くと Cookie のヘッダなし。
 */
export function patchMe(t: TestApp, payload: unknown, cookie?: string): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (cookie !== undefined) headers.cookie = cookie;
  return t.app.inject({
    method: 'PATCH',
    url: '/api/v1/me',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers,
    remoteAddress: newTestIp(),
  });
}

/**
 * PUT /api/v1/me/email・PUT /api/v1/me/password（YGO-124）。payload が文字列ならそのまま送り、Content-Type は
 * contentType（既定 application/json）。cookie を省くと Cookie のヘッダなし。
 */
export function putMe(
  t: TestApp,
  path: '/api/v1/me/email' | '/api/v1/me/password',
  payload: unknown,
  cookie?: string,
  contentType = 'application/json',
): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = { 'content-type': contentType };
  if (cookie !== undefined) headers.cookie = cookie;
  return t.app.inject({
    method: 'PUT',
    url: path,
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers,
    remoteAddress: newTestIp(),
  });
}

export interface VerifiedRegistration {
  body: RegistrationBody;
  registration: LightMyRequestResponse;
  loginBeforeVerification: LightMyRequestResponse;
  verification: LightMyRequestResponse;
  login: LightMyRequestResponse;
  cookie: string;
}

/**
 * 登録 → 確認の前のログイン → J18 → 確認 → ログインを動かし、途中の応答をすべて返す。
 * over で登録の本文の項目（年齢・誕生日など）を差し替える（YGO-114）。
 */
export async function registerVerifyLogin(
  t: TestApp,
  worker: Worker,
  mail: MockMailAdapter,
  address: string,
  over: Partial<RegistrationBody> = {},
): Promise<VerifiedRegistration> {
  const body = registrationBody(address, over);
  const registration = await postRegistration(t, body);
  expect(registration.statusCode).toBe(201);
  const loginBeforeVerification = await login(t, body);

  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === body.email);
  expect(sent).toHaveLength(1);
  const verification = await verify(t, linkToken(sent[0]!.text));
  expect(verification.statusCode).toBe(204);

  const loggedIn = await login(t, body);
  expect(loggedIn.statusCode).toBe(200);
  return {
    body,
    registration,
    loginBeforeVerification,
    verification,
    login: loggedIn,
    cookie: sessionCookieOf(loggedIn),
  };
}
