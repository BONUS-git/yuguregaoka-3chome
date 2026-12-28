import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { REAUTHENTICATION_REQUIRED_BODY, SESSION_REQUIRED_BODY, UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, newEmail, newPassword } from './helpers/app.js';
import { captureLogs, jobPayloads, responseText } from './helpers/exposure.js';
import {
  TEST_HOST,
  TEST_ORIGIN,
  type AuthedRequest,
  authed,
  issuedToken,
  postSessionToken,
  sessionCountOf,
  sessionRowOf,
  sessionRowOfToken,
} from './helpers/sessions.js';
import { type VerifiedRegistration, buildTestWorker, registerVerifyLogin } from './helpers/verified.js';

// TC-095（FR-130, NFR-013、API）: トークンの経路の守り（security.md §3.4・§3.5、ADR-0116 の D5・D8・D9・D11、YGO-157）。
// - 発行はログインと同じ規則・同じ窓で合わせて数える（メールアドレスごと 10 回／15 分・IP ごと 50 回／15 分）。
// - トークンの要求は Cookie と同じに住民ごとに数え（既定の行・再認証の 10 回／15 分）、超えれば 429 で何も変えない。
// - 認証 → 流量の制限 → 再認証 → 本文の順がトークンでも同じ。
// - CSRF（D9）: Cookie とトークンが両方ある要求・`Origin` が要求の `Host` と同じ起点でないトークンの要求は 401 で、
//   何も変えず、流量の制限に数えない。
// - トークンの値が応答の本文（発行のときを除く）・ログ・ジョブの `data` に出ない。
// 値はどれも偽物（example.com・town.example.invalid・文書用の IP（192.0.2.0/24・2001:db8::/32）・住所のプールの住所）。

const MIN = 60 * 1000;
const T0 = new Date(TEST_START).getTime();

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
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
  mail.clear();
});

let nextAddress = 1600;

async function residentWithToken(): Promise<VerifiedRegistration & { token: string; residentId: string }> {
  const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[nextAddress++]!);
  const token = issuedToken(await postSessionToken(t, { email: a.body.email, password: a.body.password }));
  const row = await sessionRowOfToken(t.db, token);
  return { ...a, token, residentId: row!.resident_id };
}

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

async function bucketSum(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT coalesce(sum(count), 0)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

function expectRateLimited(res: LightMyRequestResponse, label: string): void {
  expect(res.statusCode, label).toBe(429);
  expect(res.json().error.code, label).toBe('rate_limited');
  expect(res.headers['set-cookie'], label).toBeUndefined();
}

// Cookie だけの書き込みは、同じ起点の Origin と独自ヘッダがそろえば通る（ADR-0123、TC-148 が断る側を確かめる）。
const browser = (cookie: string): Pick<AuthedRequest, 'cookie' | 'origin' | 'requestedWith'> => ({
  cookie,
  origin: TEST_ORIGIN,
  requestedWith: 'XMLHttpRequest',
});

const login = (payload: unknown, ip?: string) =>
  t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json' },
    ...(ip === undefined ? {} : { remoteAddress: ip }),
  });

describe('TC-095 トークンの経路の守り', () => {
  test('TC-095 メールアドレスごと: ログインと発行を合わせて 10 回（15 分）まで通り、11 回目は 429 でセッションを作らない。窓が変われば戻る', async () => {
    const a = await residentWithToken();
    await t.db.query('DELETE FROM rate_limit_buckets');
    const before = await sessionCountOf(t.db, a.residentId);
    // 誤ったパスワードで、ログイン 5 回と発行 5 回を交互に（どれも別の IP）。
    for (let i = 1; i <= 10; i++) {
      const payload = { email: a.body.email, password: newPassword() };
      const res = i % 2 === 0 ? await postSessionToken(t, payload) : await login(payload, `2001:db8:950:${i}::1`);
      expect(res.statusCode, `${i} 回目`).toBe(401);
      expect(res.body).toBe(UNAUTHENTICATED_BODY);
    }
    const correct = { email: a.body.email, password: a.body.password };
    expectRateLimited(await postSessionToken(t, correct), '11 回目の発行');
    // 大文字にしたアドレスも同じ主体。ログインも同じ窓で 429。
    expectRateLimited(await postSessionToken(t, { ...correct, email: a.body.email.toUpperCase() }), '大文字のアドレス');
    expectRateLimited(await login(correct, '2001:db8:950:99::1'), 'ログイン');
    expect(await sessionCountOf(t.db, a.residentId)).toBe(before);
    // ほかのアドレスは数えが別。
    const b = await residentWithToken();
    expect(issuedToken(await postSessionToken(t, { email: b.body.email, password: b.body.password }))).toBeTruthy();

    t.clock.set(new Date(T0 + 15 * MIN));
    const token = issuedToken(await postSessionToken(t, correct));
    expect((await authed(t, { method: 'GET', url: '/api/v1/me', token })).statusCode).toBe(200);
    expect(await sessionCountOf(t.db, a.residentId)).toBe(before + 1);
  });

  test('TC-095 IP ごと: ログインと発行を合わせて 50 回（15 分）まで通り、51 回目は 429。JSON として読めない本文も数える', async () => {
    const a = await residentWithToken();
    await t.db.query('DELETE FROM rate_limit_buckets');
    const ip = '192.0.2.95';
    for (let i = 1; i <= 50; i++) {
      let res: LightMyRequestResponse;
      if (i % 5 === 0) res = await postSessionToken(t, '{not json', ip);
      else if (i % 2 === 0) res = await postSessionToken(t, { email: newEmail(), password: newPassword() }, ip);
      else res = await login({ email: newEmail(), password: newPassword() }, ip);
      expect([400, 401], `${i} 回目`).toContain(res.statusCode);
    }
    const before = await sessionCountOf(t.db, a.residentId);
    const correct = { email: a.body.email, password: a.body.password };
    expectRateLimited(await postSessionToken(t, correct, ip), '51 回目の発行');
    expectRateLimited(await postSessionToken(t, '{not json', ip), '読めない本文');
    expectRateLimited(await login(correct, ip), 'ログイン');
    expect(await sessionCountOf(t.db, a.residentId)).toBe(before);
    // ほかの IP は数えが別。
    expect(issuedToken(await postSessionToken(t, correct, '192.0.2.96'))).toBeTruthy();
    t.clock.set(new Date(T0 + 15 * MIN));
    expect(issuedToken(await postSessionToken(t, correct, ip))).toBeTruthy();
  });

  test('TC-095 住民ごと: 既定の行（300 回／5 分）は Cookie とトークンの要求を合わせて数え、超えれば 429 で何も変えない。流量の制限は再認証より先', async () => {
    const a = await residentWithToken();
    t.clock.set(new Date(T0 + 11 * MIN));
    await t.db.query('DELETE FROM rate_limit_buckets');
    const meBefore = (await authed(t, { method: 'GET', url: '/api/v1/me', token: a.token })).json();
    // 上の GET で 1 回。PATCH の 400 を Cookie で 150 回、トークンで 149 回。
    for (let i = 1; i <= 299; i++) {
      const r: AuthedRequest = { method: 'PATCH', url: '/api/v1/me', payload: {} };
      const res = await authed(t, i <= 150 ? { ...r, ...browser(a.cookie) } : { ...r, token: a.token });
      expect(res.statusCode, `${i} 回目`).toBe(400);
    }
    expectRateLimited(
      await authed(t, { method: 'PATCH', url: '/api/v1/me', token: a.token, payload: { nickname: '変えない名前' } }),
      'トークンの PATCH',
    );
    expectRateLimited(
      await authed(t, { method: 'PATCH', url: '/api/v1/me', ...browser(a.cookie), payload: { nickname: '変えない名前' } }),
      'Cookie の PATCH',
    );
    // 再認証が古い（11 分）トークンでも、再認証より先に流量の制限で 429。
    expectRateLimited(
      await authed(t, { method: 'PUT', url: '/api/v1/me/password', token: a.token, payload: { password: newPassword() } }),
      '再認証の要る操作',
    );
    // ログアウトも 429 で行は残る。
    expectRateLimited(await authed(t, { method: 'DELETE', url: '/api/v1/sessions/current', token: a.token }), 'ログアウト');
    expect(await sessionRowOfToken(t.db, a.token)).toBeDefined();

    t.clock.set(new Date(T0 + 15 * MIN));
    const meAfter = await authed(t, { method: 'GET', url: '/api/v1/me', token: a.token });
    expect(meAfter.statusCode).toBe(200);
    expect(meAfter.json()).toEqual(meBefore);
  });

  test('TC-095 住民ごと: 再認証の規則（10 回／15 分）は Cookie とトークンの要求を合わせて数え、本文の確かめより先', async () => {
    const a = await residentWithToken();
    t.clock.set(new Date(T0 + 11 * MIN));
    await t.db.query('DELETE FROM rate_limit_buckets');
    const path = '/api/v1/sessions/current/reauthentication';
    for (let i = 1; i <= 10; i++) {
      const r: AuthedRequest = { method: 'POST', url: path, payload: i % 3 === 0 ? '{not json' : { pass: 'x' } };
      const res = await authed(t, i % 2 === 0 ? { ...r, ...browser(a.cookie) } : { ...r, token: a.token });
      expect(res.statusCode, `${i} 回目`).toBe(400);
    }
    expectRateLimited(
      await authed(t, { method: 'POST', url: path, token: a.token, payload: { password: a.body.password } }),
      '11 回目（正しいパスワード）',
    );
    expect((await sessionRowOfToken(t.db, a.token))!.reauthenticated_at.getTime()).toBe(T0);
  });

  test('TC-095 §3.4 の順: 断ったトークンは数えない。再認証は本文の形より先', async () => {
    const a = await residentWithToken();
    t.clock.set(new Date(T0 + 11 * MIN));
    await t.db.query('DELETE FROM rate_limit_buckets');
    for (const authorization of ['Bearer short', `Bearer ${'A'.repeat(43)}`, `Basic ${a.token}`]) {
      for (const r of [
        { method: 'GET', url: '/api/v1/me' },
        { method: 'POST', url: '/api/v1/sessions/current/reauthentication', payload: '{not json' },
        { method: 'PUT', url: '/api/v1/me/password', payload: { password: 1 } },
      ] as const) {
        const res = await authed(t, { ...r, authorization });
        expect(res.statusCode, `${r.method} ${r.url}`).toBe(401);
        expect(res.body).toBe(SESSION_REQUIRED_BODY);
      }
    }
    expect(await bucketCount()).toBe(0);
    // 正しいトークンで再認証が古ければ、本文の形が違っても 400 でなく 401 `reauthentication_required`（数えたあと）。
    for (const payload of ['{not json', { password: 1 }]) {
      const res = await authed(t, { method: 'PUT', url: '/api/v1/me/password', token: a.token, payload });
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(REAUTHENTICATION_REQUIRED_BODY);
    }
    expect(await bucketSum()).toBe(2);
  });

  test('TC-095 CSRF: Cookie とトークンが両方ある・同じ起点でない Origin のトークンの要求は 401 で、行・last_seen_at・数えを変えない', async () => {
    const a = await residentWithToken();
    const other = await residentWithToken();
    // 1 時間を過ぎていれば、通った要求は last_seen_at を書く。断った要求では書かないことを確かめる。
    t.clock.set(new Date(T0 + 2 * 60 * MIN));
    await t.db.query('DELETE FROM rate_limit_buckets');
    const tokenRow = await sessionRowOfToken(t.db, a.token);
    const cookieRow = await sessionRowOf(t.db, a.cookie);
    const otherRow = await sessionRowOf(t.db, other.cookie);

    const both: Array<Pick<AuthedRequest, 'token' | 'cookie' | 'origin'>> = [
      { token: a.token, cookie: a.cookie },
      { token: a.token, cookie: other.cookie },
      { token: a.token, cookie: '__Host-session=short' },
      { token: a.token, cookie: `theme=dark; ${a.cookie}` },
      { token: a.token, cookie: a.cookie, origin: TEST_ORIGIN },
    ];
    const crossOrigin = [
      'https://evil.example.com',
      `http://${TEST_HOST}`,
      `${TEST_ORIGIN}:8443`,
      `https://sub.${TEST_HOST}`,
      'null',
      'not a url',
      'capacitor://localhost',
    ].map((origin) => ({ token: a.token, origin }));
    const requests: AuthedRequest[] = [];
    for (const c of [...both, ...crossOrigin]) {
      requests.push({ ...c, method: 'GET', url: '/api/v1/me' });
      requests.push({ ...c, method: 'PATCH', url: '/api/v1/me', payload: { nickname: '別のサイトの名前' } });
      requests.push({ ...c, method: 'DELETE', url: '/api/v1/sessions/current' });
      requests.push({ ...c, method: 'GET', url: '/api/v1/sessions' });
    }
    // 比べる相手は要求の Host。Origin がテストのホストでも、Host が違えば同じ起点でない。
    requests.push({ method: 'GET', url: '/api/v1/me', token: a.token, origin: TEST_ORIGIN, host: 'other.example.com' });
    for (const r of requests) {
      const res = await authed(t, r);
      const label = `${r.method} ${r.url} ${JSON.stringify({ cookie: r.cookie !== undefined, origin: r.origin, host: r.host })}`;
      expect(res.statusCode, label).toBe(401);
      expect(res.body, label).toBe(SESSION_REQUIRED_BODY);
      expect(res.headers['set-cookie'], label).toBeUndefined();
    }
    expect(await bucketCount()).toBe(0);
    expect(await sessionRowOfToken(t.db, a.token)).toEqual(tokenRow);
    expect(await sessionRowOf(t.db, a.cookie)).toEqual(cookieRow);
    expect(await sessionRowOf(t.db, other.cookie)).toEqual(otherRow);

    // 許す: トークンだけで Origin なし・同じ起点。Cookie だけの読む要求は Origin によらず通る（Cookie だけの書き込みの検査は ADR-0123・TC-148）。
    for (const r of [
      { token: a.token },
      { token: a.token, origin: TEST_ORIGIN },
      { cookie: a.cookie },
      { cookie: a.cookie, origin: 'https://evil.example.com' },
    ]) {
      const res = await authed(t, { ...r, method: 'GET', url: '/api/v1/me' });
      expect(res.statusCode, JSON.stringify(r)).toBe(200);
    }
    const nick = (await authed(t, { method: 'GET', url: '/api/v1/me', token: a.token })).json() as { nickname: unknown };
    expect(nick.nickname).not.toBe('別のサイトの名前');
    expect((await sessionRowOfToken(t.db, a.token))!.last_seen_at.getTime()).toBe(T0 + 2 * 60 * MIN);
  });

  test('TC-095 トークンの値が、発行のほかの応答・ログ・ジョブの data（worker の前と後）に出ない', async () => {
    const logs: string[] = [];
    const restore = captureLogs(logs);
    const responses: Array<[string, LightMyRequestResponse]> = [];
    let token = '';
    let jobsBefore: string[] = [];
    let jobsAfter: string[] = [];
    try {
      const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[nextAddress++]!);
      await t.db.query('DELETE FROM pgboss.job');
      mail.clear();
      const issued = await postSessionToken(t, { email: a.body.email, password: a.body.password });
      token = issuedToken(issued);
      const r = (name: string, req: AuthedRequest) => authed(t, req).then((res) => responses.push([name, res]));
      await r('me', { method: 'GET', url: '/api/v1/me', token });
      await r('patch', { method: 'PATCH', url: '/api/v1/me', token, payload: { nickname: '坂の上の住民' } });
      await r('patch 400', { method: 'PATCH', url: '/api/v1/me', token, payload: { age: 1 } });
      await r('sessions', { method: 'GET', url: '/api/v1/sessions', token });
      await r('reauth', { method: 'POST', url: '/api/v1/sessions/current/reauthentication', token, payload: { password: a.body.password } });
      await r('reauth failed', { method: 'POST', url: '/api/v1/sessions/current/reauthentication', token, payload: { password: newPassword() } });
      await r('email', { method: 'PUT', url: '/api/v1/me/email', token, payload: { email: newEmail() } });
      await r('password', { method: 'PUT', url: '/api/v1/me/password', token, payload: { password: newPassword() } });
      await r('both', { method: 'GET', url: '/api/v1/me', token, cookie: a.cookie });
      await r('cross origin', { method: 'GET', url: '/api/v1/me', token, origin: 'https://evil.example.com' });
      await r('malformed', { method: 'GET', url: '/api/v1/me', authorization: `Bearer ${token}x` });
      jobsBefore = await jobPayloads(t);
      expect(jobsBefore.length).toBeGreaterThanOrEqual(1);
      for (;;) {
        const run = await worker.runOnce('mail.send');
        if (run === null) break;
        expect(run.ok).toBe(true);
      }
      jobsAfter = await jobPayloads(t);
      await r('logout', { method: 'DELETE', url: '/api/v1/sessions/current', token });
      await r('after logout', { method: 'GET', url: '/api/v1/me', token });
    } finally {
      restore();
    }
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(responses.length).toBe(13);
    for (const [name, res] of responses) expect(responseText(res), name).not.toContain(token);
    for (const p of [...jobsBefore, ...jobsAfter]) expect(p).not.toContain(token);
    for (const m of mail.sent) expect(`${m.to}\n${m.subject}\n${m.text}`).not.toContain(token);
    for (const line of logs) expect(line).not.toContain(token);
  });
});
