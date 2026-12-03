import type { LightMyRequestResponse } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import { INTERNAL_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE } from '../src/rate-limit/limiter.js';
import { TEST_START, type TestApp, buildTestApp, newTestIp } from './helpers/app.js';

// TC-085（FR-010、YGO-137）: 住所の候補の経路は IP ごとに 10 分 60 回まで通り、61 回目が 429 `rate_limited`
// （security.md §3.5・ADR-0088・api.md §5・§7 F-01）。入居の一覧と合わせて数えることは TC-059。値はどれも偽物。
// TEST_START（JST 9:00 = UTC 0:00）は 10 分の窓の始まりにそろっている。

const TEN_MINUTES = 10 * 60_000;

let t: TestApp;

beforeAll(async () => {
  t = await buildTestApp();
});

afterAll(async () => {
  await t.close();
});

beforeEach(async () => {
  await t.db.query('DELETE FROM rate_limit_buckets');
  t.clock.set(TEST_START);
});

function getCandidates(ip: string): Promise<LightMyRequestResponse> {
  return t.app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: ip });
}

function expectCandidates(res: LightMyRequestResponse, label: string): void {
  expect(res.statusCode, label).toBe(200);
  const body = res.json() as { candidates: { address: string }[] };
  expect(Array.isArray(body.candidates), label).toBe(true);
  expect(body.candidates.length, label).toBeGreaterThan(0);
}

describe('TC-085 住所の候補の流量の制限（IP ごとに 60 回／10 分）', () => {
  test(
    'TC-085 同じ IP の 60 回までは候補が返り、61 回目は 429 rate_limited（Retry-After なし）。別の IP は 200 のまま',
    async () => {
      const ip = newTestIp();
      for (let i = 1; i <= 60; i++) {
        expectCandidates(await getCandidates(ip), `${i} 回目`);
      }

      const limited = await getCandidates(ip);
      expect(limited.statusCode).toBe(429);
      expect(limited.json()).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
      expect(limited.headers['retry-after']).toBeUndefined();
      expect(limited.body).not.toMatch(/candidates|remaining|reset|retry|残り/i);

      expectCandidates(await getCandidates(newTestIp()), '別の IP');
    },
    60_000,
  );

  test('TC-085 上限を超えた要求も数え、窓が変われば同じ IP も 200 に戻る', async () => {
    const ip = newTestIp();
    for (let i = 1; i <= 60; i++) {
      expect((await getCandidates(ip)).statusCode, `${i} 回目`).toBe(200);
    }
    expect((await getCandidates(ip)).statusCode).toBe(429);
    expect((await getCandidates(ip)).statusCode).toBe(429);

    const rows = (await t.db.query<{ count: number }>('SELECT count FROM rate_limit_buckets')).rows;
    expect(rows).toHaveLength(1);
    expect(Number(rows[0]!.count)).toBe(62);

    // 窓の終わりの 1 ミリ秒前はまだ 429、10 分たてば戻る。
    t.clock.set(new Date(new Date(TEST_START).getTime() + TEN_MINUTES - 1));
    expect((await getCandidates(ip)).statusCode).toBe(429);
    t.clock.set(new Date(new Date(TEST_START).getTime() + TEN_MINUTES));
    expectCandidates(await getCandidates(ip), '窓が変わったあと');
  }, 60_000);

  test('TC-085 流量の制限が欠けたアプリでは 500 internal', async () => {
    const app = buildApp({ clock: new FakeClock(TEST_START), db: t.db });
    try {
      const res = await app.inject({ method: 'GET', url: '/api/v1/addresses/candidates', remoteAddress: newTestIp() });
      expect(res.statusCode).toBe(500);
      expect(res.body).toBe(INTERNAL_BODY);
    } finally {
      await app.close();
    }
  });
});
