import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import { requireSession } from '../src/http/session-auth.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp, mailJobs, newEmail, newPassword, newTestIp } from './helpers/app.js';
import { TEST_HOST, TEST_ORIGIN, browserHeaders } from './helpers/csrf.js';
import { authed, issuedToken, postSessionToken, sessionRowOf } from './helpers/sessions.js';
import {
  type VerifiedRegistration,
  buildTestWorker,
  getMe,
  registerVerifyLogin,
  sessionCookieOf,
} from './helpers/verified.js';

// TC-148（FR-098, NFR-015、API）: Cookie だけで認証する、状態を変える経路の Origin・独自ヘッダの検査（YGO-224、ADR-0123、
// security.md §3.5・T-08、G-093 の (b)）。
// - 6 つの経路それぞれで、Origin がない・別のホスト・http・null・独自ヘッダがない・空の要求は 401 `unauthenticated` で断る。
//   断った要求は、流量の制限に数えず、last_seen_at・セッションの行・ニックネーム・J18 のジョブを変えない。
// - 同じ起点の Origin と独自ヘッダがそろえば、本来の応答になる。
// - 当たらない要求: Cookie だけの読む要求・認証なしの経路（ログイン）・トークンだけの書き込み（D9 のまま）。
// - `requireSession` を持つテストだけの書き込みの経路にも当たる（共通のフックであること）。
// 値はどれも偽物（example.com・town.example.invalid・evil.example.invalid・文書用の IP）。

const HOUR = 60 * 60 * 1000;
const T0 = new Date(TEST_START).getTime();
const EVIL_ORIGIN = 'https://evil.example.invalid';

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let addressIndex = 1480;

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

async function resident(): Promise<VerifiedRegistration> {
  return registerVerifyLogin(t, worker, mail, ADDRESS_POOL[addressIndex++]!);
}

async function secondSession(a: VerifiedRegistration): Promise<string> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: JSON.stringify({ email: a.body.email, password: a.body.password }),
    headers: { 'content-type': 'application/json' },
    remoteAddress: newTestIp(),
  });
  expect(res.statusCode).toBe(200);
  return sessionCookieOf(res);
}

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

/** 断る条件。headers は Cookie のほかの要求のヘッダ。 */
const REJECTED: Array<{ name: string; headers: Record<string, string> }> = [
  { name: 'Origin がない', headers: { host: TEST_HOST, 'x-requested-with': 'XMLHttpRequest' } },
  { name: '別のホストの Origin', headers: { host: TEST_HOST, origin: EVIL_ORIGIN, 'x-requested-with': 'XMLHttpRequest' } },
  {
    name: 'http の Origin',
    headers: { host: TEST_HOST, origin: `http://${TEST_HOST}`, 'x-requested-with': 'XMLHttpRequest' },
  },
  { name: 'Origin が null', headers: { host: TEST_HOST, origin: 'null', 'x-requested-with': 'XMLHttpRequest' } },
  { name: '独自ヘッダがない', headers: { host: TEST_HOST, origin: TEST_ORIGIN } },
  { name: '独自ヘッダが空', headers: { host: TEST_HOST, origin: TEST_ORIGIN, 'x-requested-with': '' } },
  { name: '独自ヘッダが空白だけ', headers: { host: TEST_HOST, origin: TEST_ORIGIN, 'x-requested-with': ' ' } },
];

interface Route {
  name: string;
  method: 'PATCH' | 'PUT' | 'POST' | 'DELETE';
  /** 住民 a と、a の 2 つ目のセッションの ID から URL を作る。 */
  url: (otherSessionId: string) => string;
  payload: (a: VerifiedRegistration) => unknown;
  status: number;
  /** 通る要求の前に要る再認証。 */
  reauth?: boolean;
}

const ROUTES: Route[] = [
  {
    name: 'PATCH /api/v1/me',
    method: 'PATCH',
    url: () => '/api/v1/me',
    payload: () => ({ nickname: '書き換えない名前' }),
    status: 200,
  },
  {
    name: 'PUT /api/v1/me/email',
    method: 'PUT',
    url: () => '/api/v1/me/email',
    payload: () => ({ email: newEmail() }),
    status: 202,
    reauth: true,
  },
  {
    name: 'PUT /api/v1/me/password',
    method: 'PUT',
    url: () => '/api/v1/me/password',
    payload: () => ({ password: newPassword() }),
    status: 204,
    reauth: true,
  },
  {
    name: 'POST /api/v1/sessions/current/reauthentication',
    method: 'POST',
    url: () => '/api/v1/sessions/current/reauthentication',
    payload: (a) => ({ password: a.body.password }),
    status: 204,
  },
  {
    name: 'DELETE /api/v1/sessions/current',
    method: 'DELETE',
    url: () => '/api/v1/sessions/current',
    payload: () => undefined,
    status: 204,
  },
  {
    name: 'DELETE /api/v1/sessions/{id}',
    method: 'DELETE',
    url: (id) => `/api/v1/sessions/${id}`,
    payload: () => undefined,
    status: 204,
  },
];

function send(route: Route, a: VerifiedRegistration, id: string, headers: Record<string, string>): Promise<LightMyRequestResponse> {
  const payload = route.payload(a);
  return t.app.inject({
    method: route.method,
    url: route.url(id),
    headers: { ...(payload === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
    ...(payload === undefined ? {} : { payload: JSON.stringify(payload) }),
    remoteAddress: newTestIp(),
  });
}

describe('TC-148 Cookie だけの状態を変える要求の Origin・独自ヘッダの検査', () => {
  test.each(ROUTES)('TC-148 $name: 断る条件の 6 つは 401 で、何も変えず数えない。そろえば本来の応答', async (route) => {
    const a = await resident();
    const secondCookie = await secondSession(a);
    const secondRow = await sessionRowOf(t.db, secondCookie);
    const otherId = secondRow!.id;
    // 1 時間を過ぎていれば、通った要求は last_seen_at を書く。断った要求では書かない。
    t.clock.set(new Date(T0 + 2 * HOUR));
    const meBefore = (await getMe(t, a.cookie)).json();
    await t.db.query('DELETE FROM pgboss.job');
    await t.db.query('DELETE FROM rate_limit_buckets');
    const rowBefore = await sessionRowOf(t.db, a.cookie);
    const secondBefore = await sessionRowOf(t.db, secondCookie);

    for (const c of REJECTED) {
      const res = await send(route, a, otherId, { cookie: a.cookie, ...c.headers });
      expect(res.statusCode, c.name).toBe(401);
      expect(res.body, c.name).toBe(SESSION_REQUIRED_BODY);
      expect(res.headers['set-cookie'], c.name).toBeUndefined();
    }
    expect(await bucketCount()).toBe(0);
    expect(await sessionRowOf(t.db, a.cookie)).toEqual(rowBefore);
    expect(await sessionRowOf(t.db, secondCookie)).toEqual(secondBefore);
    expect(await mailJobs(t.db)).toHaveLength(0);
    expect(await t.db.query('SELECT 1 FROM pgboss.job')).toHaveProperty('rowCount', 0);
    if (route.method !== 'DELETE') {
      // 状態を変える要求が通っていれば、ここで変わる（ニックネーム・パスワード）。
      expect((await getMe(t, a.cookie)).json()).toEqual(meBefore);
    }

    if (route.reauth) {
      const reauth = await t.app.inject({
        method: 'POST',
        url: '/api/v1/sessions/current/reauthentication',
        payload: JSON.stringify({ password: a.body.password }),
        headers: { 'content-type': 'application/json', ...browserHeaders(a.cookie) },
        remoteAddress: newTestIp(),
      });
      expect(reauth.statusCode).toBe(204);
    }
    const ok = await send(route, a, otherId, browserHeaders(a.cookie));
    expect(ok.statusCode, route.name).toBe(route.status);
    if (route.method === 'DELETE') {
      const gone = route.name.endsWith('{id}') ? secondCookie : a.cookie;
      expect((await getMe(t, gone)).statusCode).toBe(401);
    }
    if (route.name === 'PUT /api/v1/me/email') expect((await mailJobs(t.db)).length).toBeGreaterThan(0);
  });

  test('TC-148 当たらない要求: Cookie だけの読む要求・ログイン・トークンだけの書き込みは今のまま通る', async () => {
    const a = await resident();
    // Cookie だけの GET は Origin によらず通る。
    for (const headers of [{ cookie: a.cookie }, { cookie: a.cookie, origin: EVIL_ORIGIN, host: TEST_HOST }]) {
      const res = await t.app.inject({ method: 'GET', url: '/api/v1/me', headers, remoteAddress: newTestIp() });
      expect(res.statusCode).toBe(200);
    }
    // 認証なしの経路（ログイン）は、古い Cookie が付いていても Origin なしで通る。
    const login = await t.app.inject({
      method: 'POST',
      url: '/api/v1/sessions',
      payload: JSON.stringify({ email: a.body.email, password: a.body.password }),
      headers: { 'content-type': 'application/json', cookie: a.cookie },
      remoteAddress: newTestIp(),
    });
    expect(login.statusCode).toBe(200);
    // トークンだけの書き込みは D9 のまま（独自ヘッダも Origin も要らない）。
    const token = issuedToken(await postSessionToken(t, { email: a.body.email, password: a.body.password }));
    const patched = await authed(t, { method: 'PATCH', url: '/api/v1/me', token, payload: { nickname: '坂の上の住民' } });
    expect(patched.statusCode).toBe(200);
    // Cookie のない書き込みは、これまでどおり requireSession が 401。
    const none = await t.app.inject({
      method: 'PATCH',
      url: '/api/v1/me',
      payload: JSON.stringify({ nickname: 'x' }),
      headers: { 'content-type': 'application/json', ...browserHeaders() },
      remoteAddress: newTestIp(),
    });
    expect(none.statusCode).toBe(401);
    expect(none.body).toBe(SESSION_REQUIRED_BODY);
  });

  test('TC-148 共通のフック: requireSession を持つテストだけの書き込みの経路にも当たり、処理に届かない', async () => {
    const hits = { count: 0 };
    const probe = await buildTestApp({
      extraRoutes: (app, deps) => {
        app.post('/test-only/csrf-probe', { onRequest: [requireSession(deps)] }, async (_request, reply) => {
          hits.count += 1;
          return reply.code(204).send();
        });
      },
    });
    try {
      const a = await resident();
      for (const c of REJECTED) {
        const res = await probe.app.inject({
          method: 'POST',
          url: '/test-only/csrf-probe',
          headers: { cookie: a.cookie, ...c.headers },
          remoteAddress: newTestIp(),
        });
        expect(res.statusCode, c.name).toBe(401);
        expect(res.body, c.name).toBe(SESSION_REQUIRED_BODY);
      }
      expect(hits.count).toBe(0);
      const ok = await probe.app.inject({
        method: 'POST',
        url: '/test-only/csrf-probe',
        headers: browserHeaders(a.cookie),
        remoteAddress: newTestIp(),
      });
      expect(ok.statusCode).toBe(204);
      expect(hits.count).toBe(1);
    } finally {
      await probe.close();
    }
  });
});
