import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readSessionToken } from '../src/domain/auth/sessions.js';
import { SESSION_UNAUTHENTICATED_BODY } from '../src/http/errors.js';
import { type TestApp, buildTestApp, newTestIp } from './helpers/app.js';
import {
  type LoggedInResident,
  TEST_AUTHENTICATED_URL,
  cookieHeader,
  loggedInResident,
  sessionRow,
  testOnlyRoutes,
} from './helpers/sessions.js';

// TC-036（FR-098、API）: セッションの Cookie の属性と保存の形（YGO-115、security.md §3.3、ADR-0090 の D1）。
// Cookie は __Host- の接頭辞・HttpOnly・SameSite=Lax・Secure・Path=/ で Domain がない。sessions.token_hash は SHA-256 で、
// Cookie の平文は DB にない。JWT の形の値は通さない。値は偽物（example.com・実行時に作るパスワード）。

let t: TestApp;
let r: LoggedInResident;
let setCookie: string;

beforeAll(async () => {
  t = await buildTestApp({ routes: testOnlyRoutes({ n: 0 }) });
  r = await loggedInResident(t);
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { email: r.email, password: r.password },
    remoteAddress: newTestIp(),
  });
  expect(res.statusCode).toBe(200);
  setCookie = res.headers['set-cookie'] as string;
});

afterAll(async () => {
  await t.close();
});

function get(headers: Record<string, string> = {}) {
  return t.app.inject({ method: 'GET', url: TEST_AUTHENTICATED_URL, headers, remoteAddress: newTestIp() });
}

describe('TC-036 セッションの Cookie', () => {
  test('TC-036 Cookie は __Host- の接頭辞・HttpOnly・SameSite=Lax・Secure・Path=/ で、Domain がない', () => {
    const [nameValue, ...attrs] = setCookie.split(';').map((s) => s.trim());
    expect(nameValue!.startsWith('__Host-session=')).toBe(true);
    const lower = attrs.map((a) => a.toLowerCase());
    expect(lower).toContain('httponly');
    expect(lower).toContain('secure');
    expect(lower).toContain('samesite=lax');
    expect(lower).toContain('path=/');
    expect(lower.some((a) => a.startsWith('domain'))).toBe(false);
  });

  test('TC-036 値は 43 字の base64url で「.」がなく（JWT の形でない）、token_hash は値の SHA-256 の 32 バイト', async () => {
    expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.token).not.toContain('.');
    const row = await sessionRow(t.db, r.token);
    expect(row).toBeDefined();
    const hash = Buffer.from(row!.token_hash);
    expect(hash).toHaveLength(32);
    expect(hash.equals(createHash('sha256').update(r.token, 'utf8').digest())).toBe(true);
  });

  test('TC-036 sessions の表のどの行にも Cookie の平文が出ない', async () => {
    const rows = await t.db.query('SELECT * FROM sessions');
    expect(rows.rows.length).toBeGreaterThanOrEqual(2);
    const text = JSON.stringify(
      rows.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).map(([k, v]) => [k, Buffer.isBuffer(v) ? [v.toString('hex'), v.toString('base64url'), v.toString('latin1')] : v]),
        ),
      ),
    );
    expect(text).not.toContain(r.token);
    const tokenFromLogin = readSessionToken(setCookie.split(';')[0]);
    expect(tokenFromLogin).toBeDefined();
    expect(text).not.toContain(tokenFromLogin!);
  });

  test('TC-036 その Cookie で認証の要る経路が通る', async () => {
    const res = await get(cookieHeader(r.token));
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ resident_id: r.residentId });
  });

  test('TC-036 JWT の形の値・形の外の値・同じ名前の 2 つの Cookie・Cookie なしは同じ本文の 401', async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const jwt = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: r.residentId })}.`;
    const cases = [
      await get({ cookie: `__Host-session=${jwt}` }),
      await get({ cookie: '__Host-session=not-a-token' }),
      await get({ cookie: `__Host-session=${'A'.repeat(43)}` }),
      await get({ cookie: `__Host-session=${r.token}; __Host-session=${r.token}` }),
      await get({ cookie: `session=${r.token}` }),
      await get(),
    ];
    for (const res of cases) {
      expect(res.statusCode).toBe(401);
      expect(res.body).toBe(SESSION_UNAUTHENTICATED_BODY);
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });
});
