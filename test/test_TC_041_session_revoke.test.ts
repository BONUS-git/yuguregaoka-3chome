import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { NOT_FOUND_BODY, SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { deleteSession, getSessions, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, getMe, login, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-041（FR-100）: セッションの取り消し（DELETE /api/v1/sessions/{id}、ADR-0090 の D3・D4、api.md §7 F-02、YGO-116）。
// 再認証なしでほかの端末のセッションを消せる（行を消す）。ほかの住民の id と存在しない id は同じ本文の 404。
// 今のセッションを指せばログアウトと同じ（Cookie を消す Set-Cookie）。sessions に IP と端末の情報の列がない。値はどれも偽物。

const MIN = 60 * 1000;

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

const T0 = new Date(TEST_START).getTime();

describe('TC-041 セッションの取り消し', () => {
  test('TC-041 再認証が切れていても（ログインから 20 分）、ほかの端末のセッションを 204 で消せる', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[761]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowB = (await sessionRowOf(t.db, other))!;
    t.clock.set(new Date(T0 + 20 * MIN));

    const res = await deleteSession(t, rowB.id, a.cookie);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBeUndefined();

    // 行が消える（invalidated_at を付けるのではない）。
    const left = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE id = $1', [rowB.id]);
    expect(left.rows[0]!.n).toBe(0);
    const me = await getMe(t, other);
    expect(me.statusCode).toBe(401);
    expect(me.body).toBe(SESSION_REQUIRED_BODY);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);
    expect((await getSessions(t, a.cookie)).json().sessions).toHaveLength(1);
  });

  test('TC-041 ほかの住民の id と存在しない id は同じ本文の 404 で、ほかの住民の行は残る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[762]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[763]!);
    const rowB = (await sessionRowOf(t.db, b.cookie))!;

    const others = await deleteSession(t, rowB.id, a.cookie);
    const missing = await deleteSession(t, randomUUID(), a.cookie);
    for (const res of [others, missing]) {
      expect(res.statusCode).toBe(404);
      expect(res.body).toBe(NOT_FOUND_BODY);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(others.body).toBe(missing.body);
    expect(others.headers['content-type']).toBe(missing.headers['content-type']);
    expect(others.headers['cache-control']).toBe(missing.headers['cache-control']);

    expect(await sessionRowOf(t.db, b.cookie)).toBeDefined();
    expect((await getMe(t, b.cookie)).statusCode).toBe(200);
    expect((await getMe(t, a.cookie)).statusCode).toBe(200);
  });

  test('TC-041 一度消した id をもう一度指すと 404', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[764]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowB = (await sessionRowOf(t.db, other))!;
    expect((await deleteSession(t, rowB.id, a.cookie)).statusCode).toBe(204);
    const again = await deleteSession(t, rowB.id, a.cookie);
    expect(again.statusCode).toBe(404);
    expect(again.body).toBe(NOT_FOUND_BODY);
  });

  test('TC-041 今のセッションを指すとログアウトと同じ（204 と Cookie を消す Set-Cookie）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[765]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowA = (await sessionRowOf(t.db, a.cookie))!;
    const res = await deleteSession(t, rowA.id, a.cookie);
    expect(res.statusCode).toBe(204);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['set-cookie']).toBe('__Host-session=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
    expect(await sessionRowOf(t.db, a.cookie)).toBeUndefined();
    expect((await getMe(t, a.cookie)).statusCode).toBe(401);
    expect((await getMe(t, other)).statusCode).toBe(200);
  });

  test('TC-041 sessions に IP と端末の情報の列がない（information_schema）', async () => {
    const cols = await t.db.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'sessions' ORDER BY column_name`,
    );
    const names = cols.rows.map((c) => c.column_name);
    expect(names).toEqual([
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
    for (const name of names) expect(name).not.toMatch(/ip|addr|agent|device|user_agent/);
  });
});
