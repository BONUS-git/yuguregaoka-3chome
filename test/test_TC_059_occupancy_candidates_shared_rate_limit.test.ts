import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import { INTERNAL_BODY } from '../src/http/errors.js';
import { RATE_LIMITED_MESSAGE, createRateLimiter } from '../src/rate-limit/limiter.js';
import { TEST_START, type TestApp, buildTestApp, fakeSecret, newTestIp } from './helpers/app.js';

// TC-059（FR-115、API、YGO-117）: 入居の一覧と住所の候補は規則 addresses_ip を共有し、同じ IP で合わせて 10 分 60 回まで通り、
// 61 回目が 429 `rate_limited`（security.md §3.5・ADR-0088・ADR-0084 の D18・api.md §5）。経路の守り:
// 流量の制限のないアプリは 500、DB のないアプリでも DB を読む前に流量の制限が掛かる、書く経路（POST）はない。
// 値はどれも偽物（文書用の IP 2001:db8::/32、偽の鍵の接頭辞）。TEST_START は 10 分の窓の始まりにそろっている。

const TEN_MINUTES = 10 * 60_000;
const OCCUPANCY = '/api/v1/addresses/occupancy';
const CANDIDATES = '/api/v1/addresses/candidates';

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

function get(url: string, ip: string): Promise<LightMyRequestResponse> {
  return t.app.inject({ method: 'GET', url, remoteAddress: ip });
}

function expectLimited(res: LightMyRequestResponse, label: string): void {
  expect(res.statusCode, label).toBe(429);
  expect(res.json(), label).toEqual({ error: { code: 'rate_limited', message: RATE_LIMITED_MESSAGE, details: {} } });
  expect(res.headers['retry-after'], label).toBeUndefined();
  expect(res.body, label).not.toMatch(/houses|candidates|remaining|reset|retry|残り/i);
}

/** occupancy と candidates を交互に、合わせて 60 回送り、どれも 200 であることを確かめる。 */
async function sixtyMixed(ip: string): Promise<void> {
  for (let i = 1; i <= 60; i++) {
    const url = i % 2 === 0 ? OCCUPANCY : CANDIDATES;
    expect((await get(url, ip)).statusCode, `${i} 回目 ${url}`).toBe(200);
  }
}

describe('TC-059 入居の一覧と候補の流量の制限を合わせて数える', () => {
  for (const last of [OCCUPANCY, CANDIDATES]) {
    test(`TC-059 同じ IP で 2 つの経路を合わせて 60 回まで 200、61 回目（${last}）は 429。別の IP は 200。数えの行は 1 行`, async () => {
      const ip = newTestIp();
      await sixtyMixed(ip);
      expectLimited(await get(last, ip), '61 回目');
      expectLimited(await get(last === OCCUPANCY ? CANDIDATES : OCCUPANCY, ip), '62 回目（もう一方の経路）');

      expect((await get(OCCUPANCY, newTestIp())).statusCode).toBe(200);

      const rows = (await t.db.query<{ count: number }>('SELECT count FROM rate_limit_buckets')).rows;
      // 別の IP の 1 行と、合わせて数えた 1 行。
      expect(rows.map((r) => Number(r.count)).sort((a, b) => a - b)).toEqual([1, 62]);
    }, 60_000);
  }

  test('TC-059 occupancy だけで 60 回のあとは candidates も 429。窓の終わりの 1 ms 前はまだ 429、10 分たつと 200', async () => {
    const ip = newTestIp();
    for (let i = 1; i <= 60; i++) expect((await get(OCCUPANCY, ip)).statusCode, `${i} 回目`).toBe(200);
    expectLimited(await get(CANDIDATES, ip), '61 回目');
    const rows = (await t.db.query<{ count: number }>('SELECT count FROM rate_limit_buckets')).rows;
    expect(rows).toHaveLength(1);

    t.clock.set(new Date(new Date(TEST_START).getTime() + TEN_MINUTES - 1));
    expectLimited(await get(OCCUPANCY, ip), '窓の終わりの 1 ms 前');
    t.clock.set(new Date(new Date(TEST_START).getTime() + TEN_MINUTES));
    expect((await get(OCCUPANCY, ip)).statusCode).toBe(200);
    expect((await get(CANDIDATES, ip)).statusCode).toBe(200);
  }, 60_000);

  test('TC-059 流量の制限が欠けたアプリでは occupancy が 500 internal', async () => {
    const app = buildApp({ clock: new FakeClock(TEST_START), db: t.db });
    try {
      const res = await app.inject({ method: 'GET', url: OCCUPANCY, remoteAddress: newTestIp() });
      expect(res.statusCode).toBe(500);
      expect(res.body).toBe(INTERNAL_BODY);
    } finally {
      await app.close();
    }
  });

  test('TC-059 DB のないアプリでは 60 回目まで 500、61 回目は 429（DB を読む前に流量の制限が掛かる）', async () => {
    const limiterDb = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
    const clock = new FakeClock(TEST_START);
    const rateLimiter = createRateLimiter({ db: limiterDb, clock, hmacKey: fakeSecret('rate_limit_hmac') });
    const app = buildApp({ clock, rateLimiter });
    try {
      const ip = newTestIp();
      for (let i = 1; i <= 60; i++) {
        const res = await app.inject({ method: 'GET', url: OCCUPANCY, remoteAddress: ip });
        expect(res.statusCode, `${i} 回目`).toBe(500);
        expect(res.body).toBe(INTERNAL_BODY);
      }
      expectLimited(await app.inject({ method: 'GET', url: OCCUPANCY, remoteAddress: ip }), '61 回目');
    } finally {
      await app.close();
      await limiterDb.end();
    }
  }, 60_000);

  test('TC-059 書く経路はない（POST・PUT・PATCH・DELETE は 404）', async () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'] as const) {
      const res = await t.app.inject({ method, url: OCCUPANCY, payload: {}, remoteAddress: newTestIp() });
      expect(res.statusCode, method).toBe(404);
    }
  });
});
