import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { NOT_FOUND_BODY, SESSION_REQUIRED_BODY } from '../src/http/errors.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { deleteSession, getSessions, sessionCountOf, sessionRowOf } from './helpers/sessions.js';
import { buildTestWorker, login, patchMe, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-080（FR-100）: セッションの一覧と取り消しの経路の守り（security.md §3.4・§3.5、ADR-0090 の D3、api.md §7 F-02、YGO-116）。
// - 認証が先: Cookie がない・壊れた・切れたは、GET も DELETE も 401 `unauthenticated` で、流量の制限に数えず行を消さない。
//   Cookie がなく id が存在しなくても 404 でなく 401。
// - 既定の規則（住民ごと 300 回／5 分、表にない経路をすべて合わせて数える）を使い切ると、GET も DELETE も 429 で行は残る。
//   窓が変われば 200・204 に戻る。
// - 形の違う id は DB を引かずに同じ本文の 404 で、行は消えない。大文字の UUID は正しい id として消せる。
// 設定は RATE_LIMIT_HMAC_KEY だけ（environment.md §8.1。テストでは偽の鍵）。値はどれも偽物。

const MIN = 60 * 1000;
const DAY = 24 * 60 * MIN;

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
const FAKE_COOKIE = `__Host-session=${'A'.repeat(43)}`;
const BAD_COOKIES = [undefined, FAKE_COOKIE, '__Host-session=short'];

async function bucketCount(): Promise<number> {
  const r = await t.db.query<{ n: number }>('SELECT count(*)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

describe('TC-080 セッションの一覧と取り消しの経路の守り', () => {
  test('TC-080 Cookie がない・壊れた・切れたは GET も DELETE も 401 で、数えず行を消さない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[771]!);
    const rowA = (await sessionRowOf(t.db, a.cookie))!;
    await t.db.query('DELETE FROM rate_limit_buckets');
    for (const cookie of BAD_COOKIES) {
      const list = await getSessions(t, cookie);
      expect(list.statusCode).toBe(401);
      expect(list.body).toBe(SESSION_REQUIRED_BODY);
      for (const id of [rowA.id, randomUUID(), 'x']) {
        const del = await deleteSession(t, id, cookie);
        expect(del.statusCode, id).toBe(401);
        expect(del.body).toBe(SESSION_REQUIRED_BODY);
        expect(del.headers['set-cookie']).toBeUndefined();
      }
    }
    expect(await bucketCount()).toBe(0);
    expect(await sessionRowOf(t.db, a.cookie)).toBeDefined();

    // 切れたセッション（発行から 90 日）も同じ 401 で数えない。行は J14 が消すまで残る。
    t.clock.set(new Date(T0 + 90 * DAY));
    const expiredList = await getSessions(t, a.cookie);
    expect(expiredList.statusCode).toBe(401);
    expect(expiredList.body).toBe(SESSION_REQUIRED_BODY);
    const expiredDel = await deleteSession(t, rowA.id, a.cookie);
    expect(expiredDel.statusCode).toBe(401);
    expect(expiredDel.body).toBe(SESSION_REQUIRED_BODY);
    expect(await bucketCount()).toBe(0);
    expect(await sessionRowOf(t.db, a.cookie)).toBeDefined();
  });

  test('TC-080 既定の規則（住民ごと 300 回／5 分）を使い切ると GET も DELETE も 429 で、行は残る。窓が変われば戻る', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[772]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowB = (await sessionRowOf(t.db, other))!;
    // 既定の規則は表にない経路をすべて合わせて数える。PATCH /api/v1/me の 400 で 300 回使う。
    for (let i = 1; i <= 300; i++) {
      expect((await patchMe(t, {}, a.cookie)).statusCode, `${i} 回目`).toBe(400);
    }
    const list = await getSessions(t, a.cookie);
    expect(list.statusCode).toBe(429);
    expect(list.json().error.code).toBe('rate_limited');
    const del = await deleteSession(t, rowB.id, a.cookie);
    expect(del.statusCode).toBe(429);
    expect(del.json().error.code).toBe('rate_limited');
    expect(del.headers['set-cookie']).toBeUndefined();
    expect(await sessionRowOf(t.db, other)).toBeDefined();

    t.clock.set(new Date(T0 + 5 * MIN));
    const list2 = await getSessions(t, a.cookie);
    expect(list2.statusCode).toBe(200);
    expect(list2.json().sessions).toHaveLength(2);
    expect((await deleteSession(t, rowB.id, a.cookie)).statusCode).toBe(204);
    expect(await sessionRowOf(t.db, other)).toBeUndefined();
  });

  test('TC-080 形の違う id は同じ本文の 404 で行は消えない。大文字の UUID は正しい id として消せる', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[773]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowA = (await sessionRowOf(t.db, a.cookie))!;
    const rowB = (await sessionRowOf(t.db, other))!;
    const bad = ['x', '123', rowB.id.split('-').join(''), `{${rowB.id}}`, `${rowB.id}0`, ' '.repeat(3), 'z'.repeat(2000)];
    for (const id of bad) {
      const res = await deleteSession(t, id, a.cookie);
      expect(res.statusCode, id.slice(0, 40)).toBe(404);
      expect(res.body).toBe(NOT_FOUND_BODY);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(await sessionCountOf(t.db, rowA.resident_id)).toBe(2);

    const upper = await deleteSession(t, rowB.id.toUpperCase(), a.cookie);
    expect(upper.statusCode).toBe(204);
    expect(upper.headers['set-cookie']).toBeUndefined();
    expect(await sessionRowOf(t.db, other)).toBeUndefined();
    expect(await sessionCountOf(t.db, rowA.resident_id)).toBe(1);
  });
});
