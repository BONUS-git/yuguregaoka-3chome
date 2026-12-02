import { randomBytes } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { FAKE_KEY_PREFIX } from '../src/adapters/keys/index.js';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { TOKEN_INVALID_BODY, UNAUTHENTICATED_BODY, VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { M1_HANDLERS } from '../src/jobs/handlers/index.js';
import { buildWorker, type Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  newTestIp,
  postRegistration,
  registrationBody,
  type RegistrationBody,
} from './helpers/app.js';
import { residentAt } from './helpers/registrations.js';

// TC-020（FR-091）: メールの確認の完了 `POST /api/v1/email-verifications`（YGO-097、api.md §7・ADR-0080 の D6・ADR-0087・ADR-0102）。
// 登録（YGO-094）→ J18 を worker で動かす（YGO-096）→ モックのメールのアダプタが受けたリンクのトークンで確認 → ログイン（YGO-095）。
// 確認の前のログインは 401、確認で 204、そのあとのログインが 200。違う・期限が切れた・使ったトークンは同じ 400 `token_invalid`。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵）。ネットワークは使わない（メールはモックだけ）。

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(TEST_START).getTime();
const BASE_URL = 'https://town.example.invalid';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;

beforeAll(async () => {
  t = await buildTestApp();
  worker = await buildWorker({
    env: {
      APP_ENV: 'test',
      DATABASE_URL: process.env.DATABASE_URL,
      LETTER_KEYRING: [FAKE_KEY_PREFIX, 'letter', '1'].join(':'),
      LETTER_KEY_CURRENT_VERSION: '1',
      EMAIL_KEYRING: [FAKE_KEY_PREFIX, 'email', '1'].join(':'),
      EMAIL_KEY_CURRENT_VERSION: '1',
      PUBLIC_BASE_URL: BASE_URL,
    },
    handlers: M1_HANDLERS,
    clock: t.clock,
    supervise: false,
  });
  mail = worker.deps.mail as MockMailAdapter;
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

function verify(payload: unknown): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/email-verifications',
    payload: payload as object,
    remoteAddress: newTestIp(),
  });
}

function login(body: RegistrationBody): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { email: body.email, password: body.password },
    remoteAddress: newTestIp(),
  });
}

function linkToken(text: string): string {
  const m = /^https:\/\/town\.example\.invalid\/verify-email#token=([A-Za-z0-9_-]{43})$/m.exec(text);
  expect(m).not.toBeNull();
  return m![1]!;
}

interface Registered {
  body: RegistrationBody;
  residentId: string;
}

async function register(address: string): Promise<Registered> {
  const body = registrationBody(address);
  expect((await postRegistration(t, body)).statusCode).toBe(201);
  return { body, residentId: (await residentAt(t.db, address))! };
}

/** 登録して J18 を動かし、モックのアダプタが受けたリンクのトークンを返す。 */
async function registerAndReceive(address: string): Promise<Registered & { token: string }> {
  const r = await register(address);
  expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
  const sent = mail.sent.filter((m) => m.to === r.body.email);
  expect(sent).toHaveLength(1);
  return { ...r, token: linkToken(sent[0]!.text) };
}

async function verificationState(residentId: string): Promise<{ used_at: Date | null; email_verified_at: Date | null }> {
  const r = await t.db.query<{ used_at: Date | null; email_verified_at: Date | null }>(
    `SELECT t.used_at, c.email_verified_at FROM auth_tokens t JOIN credentials c ON c.resident_id = t.resident_id
      WHERE t.resident_id = $1`,
    [residentId],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!;
}

function expectTokenInvalid(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(400);
  expect(res.body).toBe(TOKEN_INVALID_BODY);
  expect(res.headers['cache-control']).toBe('no-store');
}

function expectUnauthenticated(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(401);
  expect(res.body).toBe(UNAUTHENTICATED_BODY);
}

describe('TC-020 メールの確認の完了（POST /api/v1/email-verifications）', () => {
  test('TC-020 確認の前のログインは 401、モックのアダプタが受けたリンクのトークンで 204、そのあとログインが 200', async () => {
    const r = await register(ADDRESS_POOL[9101]!);
    expectUnauthenticated(await login(r.body));

    expect((await worker.runOnce('mail.send'))!.ok).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]!.to).toBe(r.body.email);
    const token = linkToken(mail.sent[0]!.text);

    t.clock.set(new Date(start + 60_000));
    const res = await verify({ token });
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');

    const state = await verificationState(r.residentId);
    expect(state.used_at?.getTime()).toBe(start + 60_000);
    expect(state.email_verified_at?.getTime()).toBe(start + 60_000);

    const ok = await login(r.body);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ status: 'authenticated' });
    expect(ok.headers['set-cookie']).toEqual(expect.any(String));
  });

  test('TC-020 同じトークンの 2 回目は 400 token_invalid で、email_verified_at は変わらない', async () => {
    const r = await registerAndReceive(ADDRESS_POOL[9102]!);
    expect((await verify({ token: r.token })).statusCode).toBe(204);
    const first = await verificationState(r.residentId);

    t.clock.set(new Date(start + 120_000));
    expectTokenInvalid(await verify({ token: r.token }));
    expect(await verificationState(r.residentId)).toEqual(first);
    expect(first.email_verified_at?.getTime()).toBe(start);
  });

  test('TC-020 違うトークンと、登録からちょうど 24 時間のトークンは 400 token_invalid で、ログインは 401 のまま', async () => {
    const wrong = await registerAndReceive(ADDRESS_POOL[9103]!);
    expectTokenInvalid(await verify({ token: randomBytes(32).toString('base64url') }));
    expectTokenInvalid(await verify({ token: '' }));
    expectTokenInvalid(await verify({ token: 'x'.repeat(257) }));
    expect(await verificationState(wrong.residentId)).toEqual({ used_at: null, email_verified_at: null });
    expectUnauthenticated(await login(wrong.body));

    const late = await registerAndReceive(ADDRESS_POOL[9104]!);
    t.clock.set(new Date(start + DAY));
    expectTokenInvalid(await verify({ token: late.token }));
    expect(await verificationState(late.residentId)).toEqual({ used_at: null, email_verified_at: null });
    expectUnauthenticated(await login(late.body));

    t.clock.set(TEST_START);
    const justInTime = await registerAndReceive(ADDRESS_POOL[9105]!);
    t.clock.set(new Date(start + DAY - 1));
    expect((await verify({ token: justInTime.token })).statusCode).toBe(204);
    expect((await login(justInTime.body)).statusCode).toBe(200);
  });

  test('TC-020 token が文字列でない本文は 400 validation_failed', async () => {
    for (const payload of [{}, { token: 1 }, { token: null }, ['token']]) {
      const res = await verify(payload);
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(VALIDATION_FAILED_BODY);
    }
  });
});
