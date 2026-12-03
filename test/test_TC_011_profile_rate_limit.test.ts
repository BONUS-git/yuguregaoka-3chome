import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import type { Worker } from '../src/worker.js';
import { TEST_START, type TestApp, buildTestApp } from './helpers/app.js';
import { buildTestWorker, getProfile, registerVerifyLogin } from './helpers/verified.js';

// TC-011（FR-008、A-12）: プロフィールの取得は住民ごとに 1 時間 60 回まで通り、61 回目が 429。
// 本文に残りの数がなく、`Retry-After` もない（YGO-110、security.md §3.5・ADR-0088）。値はどれも偽物。
// TEST_START（JST 9:00 = UTC 0:00）は 1 時間の窓の始まりにそろっている。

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

describe('TC-011 プロフィールの取得の流量の制限（住民ごとに 60 回／1 時間）', () => {
  test(
    'TC-011 200 と 404 を混ぜた 60 回は通り、61 回目は 429（残りの数・Retry-After なし）。ほかの住民は別に数え、1 時間で戻る',
    async () => {
      const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[401]!);
      const b = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[402]!);

      for (let i = 1; i <= 60; i++) {
        // 偶数回は住んでいる住所（200）、奇数回は行のない住所（404）。どちらも数える。
        const target = i % 2 === 0 ? ADDRESS_POOL[402]! : ADDRESS_POOL[403]!;
        const res = await getProfile(t, target, a.cookie);
        expect(res.statusCode, `${i} 回目`).toBe(i % 2 === 0 ? 200 : 404);
      }

      const limited = await getProfile(t, ADDRESS_POOL[402]!, a.cookie);
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(limited.headers['retry-after']).toBeUndefined();
      expect(limited.headers['x-ratelimit-remaining']).toBeUndefined();
      expect(limited.headers['x-ratelimit-reset']).toBeUndefined();
      expect(limited.body).not.toMatch(/remaining|reset|retry|残り/i);
      // 上限を超えた要求も 429 のまま（住所によらない）。
      expect((await getProfile(t, ADDRESS_POOL[403]!, a.cookie)).statusCode).toBe(429);

      // ほかの住民の数えは別。
      expect((await getProfile(t, ADDRESS_POOL[401]!, b.cookie)).statusCode).toBe(200);

      // 窓の終わりの 1 ミリ秒前はまだ 429、1 時間たてば戻る。
      t.clock.set(new Date(new Date(TEST_START).getTime() + 3600_000 - 1));
      expect((await getProfile(t, ADDRESS_POOL[402]!, a.cookie)).statusCode).toBe(429);
      t.clock.set(new Date(new Date(TEST_START).getTime() + 3600_000));
      expect((await getProfile(t, ADDRESS_POOL[402]!, a.cookie)).statusCode).toBe(200);
    },
    60_000,
  );

  test('TC-011 セッションのない要求は 401 で、住民の数えに入らない', async () => {
    const a = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[404]!);
    const buckets = async (): Promise<unknown[]> =>
      (await t.db.query('SELECT key, window_start, count FROM rate_limit_buckets ORDER BY key, window_start')).rows;
    const before = await buckets();
    for (let i = 0; i < 5; i++) {
      expect((await getProfile(t, ADDRESS_POOL[404]!)).statusCode).toBe(401);
    }
    expect(await buckets()).toEqual(before);
    expect((await getProfile(t, ADDRESS_POOL[404]!, a.cookie)).statusCode).toBe(200);
  });
});
