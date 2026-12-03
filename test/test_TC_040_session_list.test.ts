import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { getSessions, sessionRowOf, tokenOf } from './helpers/sessions.js';
import { buildTestWorker, login, registerVerifyLogin, sessionCookieOf } from './helpers/verified.js';

// TC-040（FR-100）: セッションの一覧（GET /api/v1/sessions、ADR-0090 の D3、api.md §7 F-02、YGO-116）。
// 2 端末でログインすると 2 件。項目は id・created_at・last_seen_at・current だけで、id は Cookie の値とも token_hash とも違う。
// 今のセッションだけ current が true。ほかの住民のセッションと切れたセッションは出ない。値はどれも偽物。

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

interface Item {
  id: string;
  created_at: string;
  last_seen_at: string;
  current: boolean;
}

function itemsOf(body: unknown): Item[] {
  expect(Object.keys(body as object)).toEqual(['sessions']);
  return (body as { sessions: Item[] }).sessions;
}

describe('TC-040 セッションの一覧', () => {
  test('TC-040 2 端末でログインすると 2 件。項目は 4 つだけで、今のセッションだけ current', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[751]!);
    t.clock.set(new Date(T0 + MIN));
    const other = sessionCookieOf(await login(t, a.body));
    const rowA = (await sessionRowOf(t.db, a.cookie))!;
    const rowB = (await sessionRowOf(t.db, other))!;

    const res = await getSessions(t, a.cookie);
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    const items = itemsOf(res.json());
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(Object.keys(item).sort()).toEqual(['created_at', 'current', 'id', 'last_seen_at']);
      expect(typeof item.id).toBe('string');
      expect(typeof item.current).toBe('boolean');
    }
    // 新しい順。
    expect(items.map((i) => i.id)).toEqual([rowB.id, rowA.id]);
    expect(items[0]).toEqual({
      id: rowB.id,
      created_at: new Date(T0 + MIN).toISOString(),
      last_seen_at: new Date(T0 + MIN).toISOString(),
      current: false,
    });
    expect(items[1]).toEqual({
      id: rowA.id,
      created_at: new Date(T0).toISOString(),
      last_seen_at: new Date(T0).toISOString(),
      current: true,
    });

    // もう一方の Cookie で呼ぶと current が入れ替わる。
    const swapped = itemsOf((await getSessions(t, other)).json());
    expect(swapped.find((i) => i.id === rowA.id)!.current).toBe(false);
    expect(swapped.find((i) => i.id === rowB.id)!.current).toBe(true);
  });

  test('TC-040 id は Cookie の値とも token_hash（hex・base64・base64url）とも違う', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[752]!);
    const other = sessionCookieOf(await login(t, a.body));
    const res = await getSessions(t, a.cookie);
    const items = itemsOf(res.json());
    expect(items).toHaveLength(2);
    for (const cookie of [a.cookie, other]) {
      const token = tokenOf(cookie);
      const hash = (await sessionRowOf(t.db, cookie))!.token_hash;
      const forbidden = [token, hash.toString('hex'), hash.toString('base64'), hash.toString('base64url')];
      for (const value of forbidden) {
        expect(res.body).not.toContain(value);
        for (const item of items) expect(item.id).not.toBe(value);
      }
    }
  });

  test('TC-040 ほかの住民のセッションは出ない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[753]!);
    const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[754]!);
    const rowA = (await sessionRowOf(t.db, a.cookie))!;
    const rowB = (await sessionRowOf(t.db, b.cookie))!;
    const listA = itemsOf((await getSessions(t, a.cookie)).json());
    expect(listA.map((i) => i.id)).toEqual([rowA.id]);
    const listB = itemsOf((await getSessions(t, b.cookie)).json());
    expect(listB.map((i) => i.id)).toEqual([rowB.id]);
  });

  test('TC-040 切れたセッションは出ない（操作なしで 30 日）', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[755]!);
    const other = sessionCookieOf(await login(t, a.body));
    const rowB = (await sessionRowOf(t.db, other))!;
    // T0+20 日に B だけを使う（B の期限が延びる。A は T0+30 日で切れる）。
    t.clock.set(new Date(T0 + 20 * DAY));
    expect(itemsOf((await getSessions(t, other)).json())).toHaveLength(2);
    t.clock.set(new Date(T0 + 31 * DAY));
    const items = itemsOf((await getSessions(t, other)).json());
    expect(items.map((i) => i.id)).toEqual([rowB.id]);
    expect(items[0]!.current).toBe(true);
    expect(items[0]!.last_seen_at).toBe(new Date(T0 + 31 * DAY).toISOString());
  });
});
