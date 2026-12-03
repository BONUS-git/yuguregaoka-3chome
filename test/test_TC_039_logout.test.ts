import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { deleteCurrentSession, sessionCountOf, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, getMe, login, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-039（FR-098）: ログアウト（DELETE /api/v1/sessions/current、ADR-0090 の D4、api.md §7 F-02、YGO-115）。
// 今のセッションの行が消え（invalidated_at を付けるのではなく行を消す）、同じ Cookie は 401。
// 同じ住民のほかのセッションは残る。値はどれも偽物。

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

describe('TC-039 ログアウト', () => {
  test('TC-039 204 で今のセッションの行が消え、同じ Cookie は 401。同じ住民のほかのセッションは残る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[731]!);
    const other = sessionCookieOf(await login(t, a.body));
    const row = await sessionRowOf(t.db, a.cookie);
    expect(row).toBeDefined();
    expect(await sessionCountOf(t.db, row!.resident_id)).toBe(2);

    const res = await deleteCurrentSession(t, a.cookie);
    expect(res.statusCode).toBe(204);
    expect(res.body).toBe('');
    expect(res.headers['cache-control']).toBe('no-store');

    expect(await sessionRowOf(t.db, a.cookie)).toBeUndefined();
    expect(await sessionCountOf(t.db, row!.resident_id)).toBe(1);
    const left = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE id = $1', [row!.id]);
    expect(left.rows[0]!.n).toBe(0);

    const me = await getMe(t, a.cookie);
    expect(me.statusCode).toBe(401);
    expect(me.body).toBe(SESSION_REQUIRED_BODY);
    const again = await deleteCurrentSession(t, a.cookie);
    expect(again.statusCode).toBe(401);
    expect(again.body).toBe(SESSION_REQUIRED_BODY);
    expect(again.headers['set-cookie']).toBeUndefined();

    expect((await getMe(t, other)).statusCode).toBe(200);
    expect(await sessionRowOf(t.db, other)).toBeDefined();
  });

  test('TC-039 ほかの住民のセッションは消えない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[732]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[733]!);
    expect((await deleteCurrentSession(t, a.cookie)).statusCode).toBe(204);
    expect((await getMe(t, b.cookie)).statusCode).toBe(200);
    expect(await sessionRowOf(t.db, b.cookie)).toBeDefined();
  });
});
