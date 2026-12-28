import { readFileSync } from 'node:fs';
import Fastify from 'fastify';
import { describe, expect, test, vi } from 'vitest';
import { INTERNAL_BODY } from '../src/http/errors.js';
import { residentRateLimit } from '../src/http/session-auth.js';
import type { RateLimitResult, RateLimiter } from '../src/rate-limit/limiter.js';

// TC-149（FR-092, NFR-013、部品）: 住民ごとの流量の制限の onRequest `residentRateLimit`（YGO-225、G-105）。
// - 共通の場所（http/session-auth.ts）にあり、上限の内なら通し、超えたら 429 `rate_limited`（Retry-After なし）で断り、
//   limiter がなければ 500 `internal`。
// - routes/sessions.ts からは export されず、PATCH /api/v1/me は無名の関数でなくこの部品を使う。
// DB もネットワークも使わない。値はどれも偽物。

const FAKE_RESIDENT_ID = '00000000-0000-4000-8000-000000000225';

function fakeLimiter(result: RateLimitResult): { limiter: RateLimiter; hit: ReturnType<typeof vi.fn> } {
  const hit = vi.fn(async () => result);
  return { limiter: { hit } as unknown as RateLimiter, hit };
}

async function probe(deps: { rateLimiter?: RateLimiter }, route: string) {
  const app = Fastify();
  const reached = vi.fn();
  app.get(
    '/probe',
    {
      onRequest: [
        async (request) => {
          request.residentId = FAKE_RESIDENT_ID;
        },
        residentRateLimit(deps, route),
      ],
    },
    async (_request, reply) => {
      reached();
      return reply.code(204).send();
    },
  );
  const response = await app.inject({ method: 'GET', url: '/probe' });
  await app.close();
  return { response, reached };
}

describe('TC-149 residentRateLimit', () => {
  test.each(['default', 'PUT /api/v1/me/email'])('TC-149 (a) 上限の内なら通し、規則 %s で住民の ID を 1 回数える', async (route) => {
    const { limiter, hit } = fakeLimiter({ limited: false });
    const { response, reached } = await probe({ rateLimiter: limiter }, route);
    expect(response.statusCode).toBe(204);
    expect(reached).toHaveBeenCalledTimes(1);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit).toHaveBeenCalledWith(route, { residentId: FAKE_RESIDENT_ID });
  });

  test('TC-149 (b) 上限を超えたら 429 rate_limited で Retry-After を付けず、ハンドラに届かない', async () => {
    const { limiter } = fakeLimiter({ limited: true, rule: {} as never });
    const { response, reached } = await probe({ rateLimiter: limiter }, 'default');
    expect(response.statusCode).toBe(429);
    expect(response.json().error.code).toBe('rate_limited');
    expect(response.headers['retry-after']).toBeUndefined();
    expect(reached).not.toHaveBeenCalled();
  });

  test('TC-149 (c) limiter がなければ 500 internal', async () => {
    const { response, reached } = await probe({}, 'default');
    expect(response.statusCode).toBe(500);
    expect(response.body).toBe(INTERNAL_BODY);
    expect(reached).not.toHaveBeenCalled();
  });

  test('TC-149 (d) routes/sessions.ts からは export されない', async () => {
    const sessions = (await import('../src/routes/sessions.js')) as Record<string, unknown>;
    expect(sessions.residentRateLimit).toBeUndefined();
  });

  test("TC-149 (e) PATCH /api/v1/me は residentRateLimit(deps, 'default') を使い、無名の hit の呼び出しがない", () => {
    const source = readFileSync(new URL('../src/routes/me.ts', import.meta.url), 'utf8');
    const start = source.indexOf("app.patch(\n    '/api/v1/me',");
    expect(start).toBeGreaterThanOrEqual(0);
    const block = source.slice(start, source.indexOf('app.put(', start));
    expect(block).toContain("residentRateLimit(deps, 'default')");
    expect(block).not.toContain('rateLimiter.hit(');
  });
});
