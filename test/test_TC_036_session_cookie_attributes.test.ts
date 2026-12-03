import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_COOKIE_MAX_AGE_SECONDS } from '../src/domain/auth/sessions.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { deleteCurrentSession, sessionRowOf, tokenOf } from './helpers/sessions.js';
import { buildTestWorker, registerVerifyLogin } from './helpers/verified.js';

// TC-036（FR-098）: セッションの Cookie の属性と保存の形（security.md §3.3、ADR-0090、YGO-115）。
// ログインの Set-Cookie に `__Host-` の接頭辞・HttpOnly・SameSite=Lax・Secure・Path=/ があり、Domain がない。
// sessions.token_hash は Cookie の値の SHA-256 で、Cookie の値の平文は DB のどの列にもない。値は JWT の形でない。
// ログアウトで Cookie を消す Set-Cookie も同じ属性で Max-Age=0。値はどれも偽物。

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

function setCookieOf(headers: Record<string, unknown>): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : [raw];
  expect(list).toHaveLength(1);
  expect(typeof list[0]).toBe('string');
  return list[0] as string;
}

function attributesOf(setCookie: string): { name: string; value: string; attrs: Map<string, string> } {
  const [pair, ...rest] = setCookie.split(';').map((s) => s.trim());
  const eq = pair!.indexOf('=');
  const attrs = new Map<string, string>();
  for (const a of rest) {
    const i = a.indexOf('=');
    attrs.set((i < 0 ? a : a.slice(0, i)).toLowerCase(), i < 0 ? '' : a.slice(i + 1));
  }
  return { name: pair!.slice(0, eq), value: pair!.slice(eq + 1), attrs };
}

describe('TC-036 セッションの Cookie の属性と保存の形', () => {
  test('TC-036 ログインの Cookie は __Host- の接頭辞・HttpOnly・SameSite=Lax・Secure・Path=/ で Domain がない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[701]!);
    const { name, value, attrs } = attributesOf(setCookieOf(a.login.headers));
    expect(name).toBe('__Host-session');
    expect(name.startsWith('__Host-')).toBe(true);
    expect(attrs.has('httponly')).toBe(true);
    expect(attrs.has('secure')).toBe(true);
    expect(attrs.get('samesite')).toBe('Lax');
    expect(attrs.get('path')).toBe('/');
    expect(attrs.has('domain')).toBe(false);
    expect(attrs.get('max-age')).toBe(String(SESSION_COOKIE_MAX_AGE_SECONDS));
    // 値は 32 バイトの乱数の base64url（43 文字）で、JWT の形（ドットで区切った 3 つの部分）でない。
    expect(value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(value).not.toContain('.');
    expect(value).not.toMatch(/^eyJ/);
    expect(a.login.body).not.toMatch(/eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*\./);
  });

  test('TC-036 sessions.token_hash は Cookie の値の SHA-256 で、平文は DB のどの列にもない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[702]!);
    const token = tokenOf(a.cookie);
    const row = await sessionRowOf(t.db, a.cookie);
    expect(row).toBeDefined();
    expect(Buffer.from(row!.token_hash).equals(createHash('sha256').update(token, 'utf8').digest())).toBe(true);
    expect(Buffer.from(row!.token_hash).length).toBe(32);

    // sessions のどの列（文字にしたもの）にも、Cookie の値も、その base64url を戻したバイトの 16 進も出てこない。
    const all = await t.db.query<{ line: string }>(
      `SELECT row_to_json(s)::text AS line FROM sessions s
       UNION ALL SELECT encode(token_hash, 'hex') FROM sessions
       UNION ALL SELECT encode(token_hash, 'base64') FROM sessions`,
    );
    const rawHex = Buffer.from(token, 'base64url').toString('hex');
    for (const { line } of all.rows) {
      expect(line).not.toContain(token);
      expect(line.toLowerCase()).not.toContain(rawHex);
    }
    // 列は db.md §2 のとおり（IP・端末の情報・JWT を置く列はない）。
    const cols = await t.db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'sessions' ORDER BY column_name`,
    );
    expect(cols.rows.map((c) => c.column_name)).toEqual([
      'created_at',
      'expires_at',
      'id',
      'invalidated_at',
      'last_seen_at',
      'reauthenticated_at',
      'resident_id',
      'second_factor_at',
      'token_hash',
    ]);
  });

  test('TC-036 ログアウトの Set-Cookie は同じ名前と属性で、値が空・Max-Age=0', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[703]!);
    const res = await deleteCurrentSession(t, a.cookie);
    expect(res.statusCode).toBe(204);
    const { name, value, attrs } = attributesOf(setCookieOf(res.headers));
    expect(name).toBe('__Host-session');
    expect(value).toBe('');
    expect(attrs.get('max-age')).toBe('0');
    expect(attrs.has('httponly')).toBe(true);
    expect(attrs.has('secure')).toBe(true);
    expect(attrs.get('samesite')).toBe('Lax');
    expect(attrs.get('path')).toBe('/');
    expect(attrs.has('domain')).toBe(false);
  });
});
