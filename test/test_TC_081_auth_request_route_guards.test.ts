import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { VALIDATION_FAILED_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import {
  TEST_START,
  type TestApp,
  buildTestApp,
  mailJobs,
  newEmail,
  newTestIp,
  postRegistration,
  registrationBody,
} from './helpers/app.js';
import { buildTestWorker, postAuthRequest, registerVerifyLogin } from './helpers/verified.js';

// TC-081（FR-092）: 確認のメールの送り直しと再設定の依頼の経路の守り（security.md §3.5、ADR-0080 の D4、ADR-0088 の D3、
// api.md §7 F-02、YGO-120）。2 つの経路のそれぞれで:
// - IP ごとの規則（10 回／1 時間）: 読めない本文・JSON でない Content-Type・400 の要求も数え、11 回目は 429 `rate_limited`。
// - メールアドレスごとの規則（3 回／1 時間）: IP を変えても同じアドレス（大文字にしたものも同じ）の 4 回目は 429。
//   429 の本文は住民がいてもいなくても同じ。
// - 本文の形が違えば 400 `validation_failed`（オブジェクトでない・email がない・文字列でない・`@` がない・255 文字）。
// - 400 と 429 では auth_tokens の行も J18 も増えない。窓が変われば 202 に戻る。
// 値はどれも偽物（example.com・example.invalid・実行時に作るパスワードと鍵・文書用の IP）。

const HOUR = 60 * 60 * 1000;
const start = new Date(TEST_START).getTime();
const RATE_LIMITED_BODY = { error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } };

type Path = '/api/v1/email-verification-requests' | '/api/v1/password-reset-requests';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let poolIndex = 400;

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

async function counts(): Promise<{ tokens: number; jobs: number }> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM auth_tokens');
  return { tokens: r.rows[0]!.n, jobs: (await mailJobs(t.db)).length };
}

/**
 * その経路で 202 ならトークンと J18 を作る住民のメールアドレス（送り直しは未確認の登録、再設定の依頼は確認済みの住民）。
 * 作るときの J18 は消す。
 */
async function residentFor(path: Path): Promise<string> {
  const address = ADDRESS_POOL[poolIndex++]!;
  let email: string;
  if (path === '/api/v1/password-reset-requests') {
    await t.db.query('DELETE FROM pgboss.job');
    email = (await registerVerifyLogin(t, worker, mail, address)).body.email;
  } else {
    const body = registrationBody(address);
    expect((await postRegistration(t, body)).statusCode).toBe(201);
    email = body.email;
  }
  await t.db.query('DELETE FROM pgboss.job');
  return email;
}

function postRaw(path: Path, raw: string, contentType: string, ip: string): Promise<LightMyRequestResponse> {
  return t.app.inject({ method: 'POST', url: path, payload: raw, headers: { 'content-type': contentType }, remoteAddress: ip });
}

function expectRateLimited(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(429);
  expect(res.json()).toEqual(RATE_LIMITED_BODY);
}

function expectValidationFailed(res: LightMyRequestResponse): void {
  expect(res.statusCode).toBe(400);
  expect(res.body).toBe(VALIDATION_FAILED_BODY);
}

describe.each<Path>(['/api/v1/email-verification-requests', '/api/v1/password-reset-requests'])('TC-081 %s', (path) => {
  test('TC-081 IP ごとの規則: 読めない本文・JSON でない Content-Type・400 の要求も数え、11 回目は 429 で何も作らず、窓が変われば 202', async () => {
    const email = await residentFor(path);
    const ip = newTestIp();
    expectValidationFailed(await postRaw(path, '{', 'application/json', ip));
    expectValidationFailed(await postRaw(path, JSON.stringify({ email: newEmail() }), 'text/plain', ip));
    expectValidationFailed(await postAuthRequest(t, path, {}, ip));
    for (let i = 4; i <= 10; i++) {
      expect((await postAuthRequest(t, path, { email: newEmail() }, ip)).statusCode, `${i} 回目`).toBe(202);
    }
    const before = await counts();
    expectRateLimited(await postAuthRequest(t, path, { email }, ip));
    expectRateLimited(await postRaw(path, '{', 'application/json', ip));
    expect(await counts()).toEqual(before);

    t.clock.set(new Date(start + HOUR));
    const res = await postAuthRequest(t, path, { email }, ip);
    expect(res.statusCode).toBe(202);
    const after = await counts();
    expect(after.jobs).toBe(before.jobs + 1);
  });

  test('TC-081 メールアドレスごとの規則: IP を変えても、大文字にしても同じアドレスの 4 回目は 429 で、本文は住民の有無で変わらない', async () => {
    const email = await residentFor(path);
    for (const variant of [email, email.toUpperCase(), email]) {
      expect((await postAuthRequest(t, path, { email: variant }, newTestIp())).statusCode).toBe(202);
    }
    const before = await counts();
    const limitedResident = await postAuthRequest(t, path, { email: email.toUpperCase() }, newTestIp());
    expectRateLimited(limitedResident);
    expect(await counts()).toEqual(before);

    const missing = newEmail();
    for (let i = 1; i <= 3; i++) {
      expect((await postAuthRequest(t, path, { email: missing }, newTestIp())).statusCode).toBe(202);
    }
    const limitedMissing = await postAuthRequest(t, path, { email: missing }, newTestIp());
    expectRateLimited(limitedMissing);
    expect(limitedMissing.body).toBe(limitedResident.body);

    t.clock.set(new Date(start + HOUR));
    expect((await postAuthRequest(t, path, { email }, newTestIp())).statusCode).toBe(202);
    expect((await counts()).jobs).toBe(before.jobs + 1);
  });

  test('TC-081 本文の形が違えば 400 validation_failed で、住民のアドレスに近い値でも何も作らない', async () => {
    const email = await residentFor(path);
    const before = await counts();
    const bodies: unknown[] = [
      '[]',
      '"resident@example.com"',
      'null',
      {},
      { address: email },
      { email: 1 },
      { email: [email] },
      { email: email.replace('@', '.') },
      { email: `${email} ` },
      { email: `${'a'.repeat(243)}@example.com` },
    ];
    expect(`${'a'.repeat(243)}@example.com`).toHaveLength(255);
    for (const body of bodies) {
      expectValidationFailed(await postAuthRequest(t, path, body, newTestIp()));
    }
    expect(await counts()).toEqual(before);
    // 254 文字は形に合う（アドレスがないので何も作らないが 202）。
    expect((await postAuthRequest(t, path, { email: `${'a'.repeat(242)}@example.com` }, newTestIp())).statusCode).toBe(202);
  });
});
