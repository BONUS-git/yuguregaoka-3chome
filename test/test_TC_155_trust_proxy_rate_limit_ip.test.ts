import { describe, expect, test, vi } from 'vitest';
import { FAKE_KEY_PREFIX } from '../src/adapters/keys/index.js';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import { ConfigError, type Env, loadWebConfig } from '../src/config.js';
import type { RateLimitResult, RateLimiter } from '../src/rate-limit/limiter.js';
import { startWeb } from '../src/server.js';

// TC-155（FR-092, NFR-013、結合）: 流量の制限の IP が、信じるプロキシの設定 TRUST_PROXY で正しく読まれる
// （YGO-232、gaps.md G-090、ADR-0124、security.md §3.5、environment.md §8.1）。
// - 設定がない・空なら X-Forwarded-For を無視し、接続の相手で数える。
// - 設定があれば、X-Forwarded-For を右からたどり、信じるプロキシでない最初のアドレスで数える（左の偽の値は使わない）。
// - true・*・ホップ数・名前・範囲の外の値は ConfigError で断る。
// ネットワークは使わない（inject）。DB は test/setup.ts のファイルごとの DB。IP は文書用の範囲（RFC 5737・3849）だけ。

const P = 'TC-155';
const ROUTE = 'POST /api/v1/registrations';

function webEnv(over: Record<string, string | undefined> = {}): Env {
  return {
    APP_ENV: 'test',
    DATABASE_URL: process.env.DATABASE_URL,
    LETTER_KEYRING: `${FAKE_KEY_PREFIX}:letter:1`,
    LETTER_KEY_CURRENT_VERSION: '1',
    EMAIL_KEYRING: `${FAKE_KEY_PREFIX}:email:1`,
    EMAIL_KEY_CURRENT_VERSION: '1',
    SESSION_SIGNING_KEY: `${FAKE_KEY_PREFIX}:session`,
    RESET_TOKEN_SIGNING_KEY: `${FAKE_KEY_PREFIX}:reset`,
    RATE_LIMIT_HMAC_KEY: `${FAKE_KEY_PREFIX}:rate`,
    EMAIL_HMAC_KEYRING: `${FAKE_KEY_PREFIX}:email_hmac:1`,
    EMAIL_HMAC_KEY_CURRENT_VERSION: '1',
    ...over,
  };
}

function fakeLimiter(result: RateLimitResult = { limited: false }) {
  const hit = vi.fn(async () => result);
  return { limiter: { hit } as unknown as RateLimiter, hit };
}

// buildApp だけ（偽の limiter）。limiter が受け取った { ip } を返す。
async function countedIp(
  trustProxy: readonly string[] | undefined,
  remoteAddress: string,
  xff?: string,
): Promise<unknown> {
  const { limiter, hit } = fakeLimiter();
  const app = buildApp({ rateLimiter: limiter, trustProxy });
  try {
    await app.inject({
      method: 'POST',
      url: '/api/v1/registrations',
      remoteAddress,
      headers: xff === undefined ? {} : { 'x-forwarded-for': xff },
      payload: {},
    });
  } finally {
    await app.close();
  }
  expect(hit).toHaveBeenCalled();
  const call = hit.mock.calls[0] as unknown as [string, { ip: string }];
  expect(call[0]).toBe(ROUTE);
  return call[1].ip;
}

describe(`${P} (a) 設定の読み込み`, () => {
  test(`${P} TRUST_PROXY がない・空なら []`, () => {
    expect(loadWebConfig(webEnv()).trustProxy).toEqual([]);
    expect(loadWebConfig(webEnv({ TRUST_PROXY: '' })).trustProxy).toEqual([]);
    expect(loadWebConfig(webEnv({ TRUST_PROXY: ' , ' })).trustProxy).toEqual([]);
  });

  test(`${P} 前後に空白のある IP・CIDR の一覧は trim した配列になる`, () => {
    const c = loadWebConfig(webEnv({ TRUST_PROXY: ' 192.0.2.10 , 198.51.100.0/24,2001:db8::/32 ' }));
    expect(c.trustProxy).toEqual(['192.0.2.10', '198.51.100.0/24', '2001:db8::/32']);
  });
});

describe(`${P} (b) 断る条件`, () => {
  test.each(['true', '*', '1', 'loopback', '192.0.2.300', '10.0.0.0/33', '2001:db8::/129', '10.0.0.0/', '10.0.0.0/x', '0.0.0.0/0', '::/0'])(
    `${P} TRUST_PROXY=%s は ConfigError`,
    (value) => {
      let caught: unknown;
      try {
        loadWebConfig(webEnv({ TRUST_PROXY: value }));
      } catch (e) {
        caught = e;
      }
      expect(caught).toBeInstanceOf(ConfigError);
      const problems = (caught as ConfigError).problems;
      expect(problems).toHaveLength(1);
      expect(problems[0]).toContain('TRUST_PROXY');
      expect(problems[0]).toContain(`"${value}"`);
    },
  );

  test(`${P} 誤りが 2 つなら 2 件出る`, () => {
    let caught: unknown;
    try {
      loadWebConfig(webEnv({ TRUST_PROXY: '192.0.2.10,true,loopback' }));
    } catch (e) {
      caught = e;
    }
    expect((caught as ConfigError).problems).toHaveLength(2);
  });
});

describe(`${P} (c) buildApp だけ: limiter が受け取る IP`, () => {
  test.each([undefined, [] as string[]])(`${P} 信じない設定（%j）では X-Forwarded-For を無視し、接続の相手で数える`, async (tp) => {
    expect(await countedIp(tp, '192.0.2.1', '203.0.113.7')).toBe('192.0.2.1');
  });

  test(`${P} 信じる設定では X-Forwarded-For の利用者のアドレスで数える`, async () => {
    expect(await countedIp(['192.0.2.1'], '192.0.2.1', '203.0.113.7')).toBe('203.0.113.7');
  });

  test(`${P} 左に偽の値を足しても、利用者のアドレスで数える`, async () => {
    expect(await countedIp(['192.0.2.1'], '192.0.2.1', '198.51.100.99, 203.0.113.7')).toBe('203.0.113.7');
  });

  test(`${P} 相手が信じないアドレスなら、X-Forwarded-For を無視してその相手で数える`, async () => {
    expect(await countedIp(['192.0.2.1'], '198.51.100.5', '203.0.113.7')).toBe('198.51.100.5');
  });

  test(`${P} CIDR で 2 段のプロキシを通っても、利用者のアドレスで数える`, async () => {
    expect(await countedIp(['192.0.2.0/24'], '192.0.2.1', '203.0.113.7, 192.0.2.50')).toBe('203.0.113.7');
  });
});

describe(`${P} (d) 入口と本物の limiter（登録は 3 回／1 時間）`, () => {
  async function post(
    app: { inject: (o: object) => Promise<{ statusCode: number }> },
    remoteAddress: string,
    xff: string,
  ): Promise<number> {
    const r = await app.inject({
      method: 'POST',
      url: '/api/v1/registrations',
      remoteAddress,
      headers: { 'x-forwarded-for': xff },
      payload: {},
    });
    return r.statusCode;
  }

  test(`${P} 信じる設定では、利用者ごとに 4 回目が 429 になり、別の利用者は通る`, async () => {
    const web = await startWeb({
      env: webEnv({ TRUST_PROXY: '192.0.2.0/24' }),
      clock: new FakeClock('2026-12-01T00:00:00Z'),
    });
    try {
      const codes: number[] = [];
      for (let i = 0; i < 4; i++) codes.push(await post(web.app, '192.0.2.1', '203.0.113.11'));
      expect(codes).toEqual([400, 400, 400, 429]);
      expect(await post(web.app, '192.0.2.1', '203.0.113.12')).toBe(400);
    } finally {
      await web.close();
    }
  });

  test(`${P} 信じない設定では、X-Forwarded-For を毎回変えても 4 回目が 429 になる`, async () => {
    const web = await startWeb({ env: webEnv(), clock: new FakeClock('2026-12-02T00:00:00Z') });
    try {
      const codes: number[] = [];
      for (let i = 0; i < 4; i++) codes.push(await post(web.app, '192.0.2.2', `203.0.113.${20 + i}`));
      expect(codes).toEqual([400, 400, 400, 429]);
    } finally {
      await web.close();
    }
  });
});
