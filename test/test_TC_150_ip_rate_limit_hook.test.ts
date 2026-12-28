import { readFileSync, readdirSync } from 'node:fs';
import Fastify from 'fastify';
import { describe, expect, test, vi } from 'vitest';
import { INTERNAL_BODY } from '../src/http/errors.js';
import { emailToCount, ipRateLimit } from '../src/http/session-auth.js';
import type { RateLimitResult, RateLimiter } from '../src/rate-limit/limiter.js';
import type { RateLimitSubject } from '../src/rate-limit/rules.js';

// TC-150（FR-092, NFR-013、部品）: IP ごとの流量の制限の onRequest `ipRateLimit` と `emailToCount`（YGO-226、G-106）。
// - 共通の場所（http/session-auth.ts）にあり、上限の内なら通し、超えたら 429 `rate_limited`（Retry-After なし）で断り、
//   limiter がなければ 500 `internal`。
// - `emailToCount` の定義は 1 か所だけ。routes/ に `{ ip: request.ip }` の無名の数えが残らない。
// DB もネットワークも使わない。値はどれも偽物。

function fakeLimiter(result: RateLimitResult): { limiter: RateLimiter; hit: ReturnType<typeof vi.fn> } {
  const hit = vi.fn(async () => result);
  return { limiter: { hit } as unknown as RateLimiter, hit };
}

async function probe(
  deps: { rateLimiter?: RateLimiter },
  route: string,
  subjects?: readonly RateLimitSubject[],
) {
  const app = Fastify();
  const reached = vi.fn();
  app.get('/probe', { onRequest: ipRateLimit(deps, route, subjects) }, async (_request, reply) => {
    reached();
    return reply.code(204).send();
  });
  const response = await app.inject({ method: 'GET', url: '/probe', remoteAddress: '192.0.2.226' });
  await app.close();
  return { response, reached };
}

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

describe('TC-150 ipRateLimit', () => {
  test('TC-150 (a) 上限の内なら通し、subjects なしでは第 3 引数なしで 1 回数える', async () => {
    const { limiter, hit } = fakeLimiter({ limited: false });
    const { response, reached } = await probe({ rateLimiter: limiter }, 'POST /fake/route');
    expect(response.statusCode).toBe(204);
    expect(reached).toHaveBeenCalledTimes(1);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0]).toEqual(['POST /fake/route', { ip: '192.0.2.226' }]);
  });

  test("TC-150 (a) subjects ['ip'] を渡したら { subjects: ['ip'] } つきで数える", async () => {
    const { limiter, hit } = fakeLimiter({ limited: false });
    const { response } = await probe({ rateLimiter: limiter }, 'POST /fake/route', ['ip']);
    expect(response.statusCode).toBe(204);
    expect(hit).toHaveBeenCalledTimes(1);
    expect(hit.mock.calls[0]).toEqual(['POST /fake/route', { ip: '192.0.2.226' }, { subjects: ['ip'] }]);
  });

  test('TC-150 (b) 上限を超えたら 429 rate_limited で Retry-After を付けず、ハンドラに届かない', async () => {
    const { limiter } = fakeLimiter({ limited: true, rule: {} as never });
    const { response, reached } = await probe({ rateLimiter: limiter }, 'POST /fake/route');
    expect(response.statusCode).toBe(429);
    expect(response.json().error.code).toBe('rate_limited');
    expect(response.headers['retry-after']).toBeUndefined();
    expect(reached).not.toHaveBeenCalled();
  });

  test('TC-150 (c) limiter がなければ 500 internal', async () => {
    const { response, reached } = await probe({}, 'POST /fake/route');
    expect(response.statusCode).toBe(500);
    expect(response.body).toBe(INTERNAL_BODY);
    expect(reached).not.toHaveBeenCalled();
  });
});

describe('TC-150 emailToCount', () => {
  test('TC-150 (d) 空白でない email の文字列なら、そのまま返す', () => {
    expect(emailToCount({ email: 'someone@example.invalid' })).toBe('someone@example.invalid');
  });

  test.each([
    ['空白だけ', { email: '   ' }],
    ['数値', { email: 1 }],
    ['null', { email: null }],
    ['email なし', {}],
    ['配列', [{ email: 'someone@example.invalid' }]],
    ['文字列の本文', 'someone@example.invalid'],
    ['null の本文', null],
  ])('TC-150 (d) %s なら undefined', (_name, body) => {
    expect(emailToCount(body)).toBeUndefined();
  });
});

describe('TC-150 ソースの点検', () => {
  const routesDir = '../src/routes/';
  const routeFiles = readdirSync(new URL(routesDir, import.meta.url)).filter((f) => f.endsWith('.ts'));

  test('TC-150 (e) emailToCount の定義は src/ に 1 つだけで、session-auth.ts にある', () => {
    const defining: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(new URL(dir, import.meta.url), { withFileTypes: true })) {
        if (entry.isDirectory()) walk(`${dir}${entry.name}/`);
        else if (entry.name.endsWith('.ts') && /function emailToCount\b/.test(read(`${dir}${entry.name}`))) {
          defining.push(`${dir}${entry.name}`);
        }
      }
    };
    walk('../src/');
    expect(defining).toEqual(['../src/http/session-auth.ts']);
  });

  test('TC-150 (e) src/routes/ のどのファイルにも { ip: request.ip } が残っていない', () => {
    expect(routeFiles.length).toBeGreaterThan(0);
    for (const file of routeFiles) {
      expect(read(`${routesDir}${file}`), file).not.toContain('{ ip: request.ip }');
    }
  });

  test.each(['registrations.ts', 'sessions.ts', 'auth-requests.ts'])(
    'TC-150 (e) %s は ipRateLimit( を使う',
    (file) => {
      expect(read(`${routesDir}${file}`)).toContain('ipRateLimit(');
    },
  );
});
