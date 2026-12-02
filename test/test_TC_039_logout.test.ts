import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { SESSION_UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, newTestIp } from './helpers/app.js';
import {
  TEST_AUTHENTICATED_URL,
  cookieHeader,
  loggedInResident,
  loginAgain,
  sessionCount,
  sessionRow,
  testOnlyRoutes,
} from './helpers/sessions.js';

// TC-039（FR-098、API）: ログアウト（YGO-115、api.md §7 F-02、ADR-0090 の D3・D4）。
// DELETE /api/v1/sessions/current で今のセッションの行が消え、同じ Cookie は 401。同じ住民のほかのセッションは残る。
// 値は偽物（example.com・実行時に作るパスワード）。

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp({ routes: testOnlyRoutes({ n: 0 }) });
});

afterAll(async () => {
  await t.close();
});

function logout(headers: Record<string, string> = {}) {
  return t.app.inject({ method: 'DELETE', url: '/api/v1/sessions/current', headers, remoteAddress: newTestIp() });
}

function get(token: string) {
  return t.app.inject({ method: 'GET', url: TEST_AUTHENTICATED_URL, headers: cookieHeader(token), remoteAddress: newTestIp() });
}

describe('TC-039 ログアウト', () => {
  test('TC-039 ログアウトで 204、そのセッションの行が消えて Cookie を消す Set-Cookie が返り、ほかのセッションは残る', async () => {
    const r = await loggedInResident(t);
    const other = await loginAgain(t, r);
    expect(await sessionCount(t.db, r.residentId)).toBe(2);

    const res = await logout(cookieHeader(r.token));
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    const cleared = res.headers['set-cookie'] as string;
    expect(cleared).toMatch(/^__Host-session=;/);
    expect(cleared).toMatch(/Max-Age=0/);
    expect(cleared).toMatch(/Path=\//);
    expect(cleared).toMatch(/Secure/);
    expect(cleared).toMatch(/HttpOnly/);
    expect(cleared).not.toMatch(/Domain=/i);

    expect(await sessionRow(t.db, r.token)).toBeUndefined();
    expect(await sessionRow(t.db, other)).toBeDefined();
    expect(await sessionCount(t.db, r.residentId)).toBe(1);
    expect((await get(other)).statusCode).toBe(200);
  });

  test('TC-039 ログアウトした Cookie は、ログアウトでも認証の要る経路でも 401', async () => {
    const r = await loggedInResident(t);
    expect((await logout(cookieHeader(r.token))).statusCode).toBe(204);

    for (const res of [await logout(cookieHeader(r.token)), await get(r.token)]) {
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_UNAUTHENTICATED_BODY);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
  });

  test('TC-039 Cookie なしのログアウトは 401 で、どの行も消さない', async () => {
    const r = await loggedInResident(t);
    const all = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions');
    const res = await logout();
    expect(res.statusCode).toBe(401);
    expect(res.body).toBe(SESSION_UNAUTHENTICATED_BODY);
    const after = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions');
    expect(after.rows[0]!.n).toBe(all.rows[0]!.n);
    expect(await sessionRow(t.db, r.token)).toBeDefined();
  });
});
