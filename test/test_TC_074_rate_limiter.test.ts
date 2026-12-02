import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClock } from '../src/clock.js';
import {
  RateLimitError,
  createRateLimiter,
  normalizeIp,
  replyRateLimited,
  type RateLimiter,
} from '../src/rate-limit/limiter.js';
import { RATE_LIMIT_ROUTES, RATE_LIMIT_RULES, type RateLimitSubject } from '../src/rate-limit/rules.js';

// TC-074（NFR-013, FR-092、部品）: 流量の制限の部品（YGO-093、ADR-0088・security.md §3.5、表は db.md §2）。
// 経路につないだ 429（TC-019 の 429 の場合ほか）は使う FR のチケット（YGO-094 ほか）で確かめる。
// DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。偽の値: 鍵は EXAMPLE_KEY_DO_NOT_USE、
// IP は文書用の範囲（192.0.2.0/24・2001:db8::/32）、メールは example.invalid、住民 ID は実行時に生成する。

const KEY = 'EXAMPLE_KEY_DO_NOT_USE';
const START = '2026-12-01T00:10:00.000Z';
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

let pool: pg.Pool;
let clock: FakeClock;
let limiter: RateLimiter;

beforeAll(() => {
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
});

afterAll(async () => {
  await pool.end();
});

beforeEach(async () => {
  await pool.query('TRUNCATE rate_limit_buckets');
  clock = new FakeClock(START);
  limiter = createRateLimiter({ db: pool, clock, hmacKey: KEY });
});

const hmac = (rule: string, subject: string): Buffer =>
  createHmac('sha256', KEY).update(`${rule}:${subject}`, 'utf8').digest();

async function countOf(rule: string, subject: string): Promise<number | undefined> {
  const r = await pool.query<{ count: number }>('SELECT count FROM rate_limit_buckets WHERE key = $1', [
    hmac(rule, subject),
  ]);
  expect(r.rows.length).toBeLessThanOrEqual(1);
  return r.rows[0]?.count;
}

async function totalRows(): Promise<number> {
  const r = await pool.query<{ n: string }>('SELECT count(*) AS n FROM rate_limit_buckets');
  return Number(r.rows[0]!.n);
}

// ---- security.md §3.5 の規則の表を読む ----

type Spec = { subject: RateLimitSubject; limit: number; windowSeconds: number };

const SUBJECTS: Record<string, RateLimitSubject> = {
  IP: 'ip',
  要求のメールアドレス: 'email',
  住民: 'resident',
  '認証の要る経路は住民、認証なしの経路は IP': 'resident_or_ip',
};
const UNITS: Record<string, number> = { 分: 60, 時間: 3600, 日: 86400 };

function readSecurityTable(): Map<string, Spec[]> {
  const md = readFileSync(fileURLToPath(new URL('../.ai/security.md', import.meta.url)), 'utf8');
  const lines = md.split('\n');
  const start = lines.findIndex((l) => l.includes('規則の表（正本'));
  expect(start).toBeGreaterThan(0);
  const out = new Map<string, Spec[]>();
  for (const line of lines.slice(start + 1)) {
    const t = line.trim();
    if (t === '') {
      if (out.size > 0) break;
      continue;
    }
    if (!t.startsWith('|') || t.startsWith('|---') || t.startsWith('| 経路 |')) continue;
    const cells = t.split('|').map((c) => c.trim());
    const [routeCell, subjectCell, limitCell] = [cells[1]!, cells[2]!, cells[3]!];
    const routes = [...routeCell.matchAll(/`((?:GET|POST|PUT|PATCH|DELETE) [^`]+)`/g)].map((m) => m[1]!);
    const keys = routes.length > 0 ? routes : ['default'];
    const subject = SUBJECTS[subjectCell];
    expect(subject, subjectCell).toBeDefined();
    const limits = [...limitCell.matchAll(/(\d+) 回／(\d+) (分|時間|日)/g)].map((m) => ({
      subject: subject!,
      limit: Number(m[1]),
      windowSeconds: Number(m[2]) * UNITS[m[3]!]!,
    }));
    expect(limits.length, limitCell).toBeGreaterThan(0);
    for (const k of keys) out.set(k, [...(out.get(k) ?? []), ...limits]);
  }
  return out;
}

const bySpec = (a: Spec, b: Spec): number =>
  a.subject.localeCompare(b.subject) || a.windowSeconds - b.windowSeconds || a.limit - b.limit;

test('TC-074 規則の定義が security.md §3.5 の規則の表と過不足なく合い、規則の名前は重ならない', () => {
  const table = readSecurityTable();
  expect(Object.keys(RATE_LIMIT_ROUTES).sort()).toEqual([...table.keys()].sort());
  for (const [route, specs] of table) {
    const got = RATE_LIMIT_ROUTES[route]!.map(({ subject, limit, windowSeconds }) => ({ subject, limit, windowSeconds }));
    expect(got.sort(bySpec), route).toEqual([...specs].sort(bySpec));
  }
  // 入居の一覧と候補は同じ規則を共有する。
  expect(RATE_LIMIT_ROUTES['GET /api/v1/addresses/occupancy']).toEqual([RATE_LIMIT_RULES.addressesIp]);
  expect(RATE_LIMIT_ROUTES['GET /api/v1/addresses/candidates']![0]).toBe(RATE_LIMIT_RULES.addressesIp);
  const names = Object.values(RATE_LIMIT_RULES).map((r) => r.name);
  expect(new Set(names).size).toBe(names.length);
});

const REG = 'POST /api/v1/registrations';

test('TC-074 登録は同じ IP の 4 回目が 1 時間の規則に、1 日の 11 回目が 1 日の規則に当たる', async () => {
  const ip = '192.0.2.10';
  for (let i = 0; i < 3; i++) expect(await limiter.hit(REG, { ip })).toEqual({ limited: false });
  expect(await limiter.hit(REG, { ip })).toEqual({ limited: true, rule: RATE_LIMIT_RULES.registrationIpHour });
  // 別の IP は数えが別。
  expect(await limiter.hit(REG, { ip: '192.0.2.11' })).toEqual({ limited: false });
  // 次の時間の窓（1 日の数えは 4 → 7 → 10）。
  clock.advance(HOUR);
  for (let i = 0; i < 3; i++) expect((await limiter.hit(REG, { ip })).limited).toBe(false);
  clock.advance(HOUR);
  for (let i = 0; i < 3; i++) expect((await limiter.hit(REG, { ip })).limited).toBe(false);
  clock.advance(HOUR);
  expect(await limiter.hit(REG, { ip })).toEqual({ limited: true, rule: RATE_LIMIT_RULES.registrationIpDay });
  // UTC の次の日は 1 日の数えが新しい窓。
  clock.set('2026-12-02T00:00:00.000Z');
  expect(await limiter.hit(REG, { ip })).toEqual({ limited: false });
});

test('TC-074 上限を超えた要求も数えに残る', async () => {
  const ip = '192.0.2.20';
  for (let i = 0; i < 6; i++) await limiter.hit(REG, { ip });
  expect(await countOf('registration_ip_hour', ip)).toBe(6);
  expect(await countOf('registration_ip_day', ip)).toBe(6);
});

test('TC-074 key は規則の名前と主体の HMAC で平文を含まず、window_start は窓の始まり、updated_at は最後に数えた時刻', async () => {
  const ip = '192.0.2.30';
  clock.set('2026-12-01T05:42:17.250Z');
  await limiter.hit(REG, { ip });
  clock.set('2026-12-01T05:59:59.999Z');
  await limiter.hit(REG, { ip });
  const r = await pool.query<{ key: Buffer; window_start: Date; count: number; updated_at: Date }>(
    'SELECT key, window_start, count, updated_at FROM rate_limit_buckets ORDER BY window_start',
  );
  expect(r.rows).toHaveLength(2);
  const [day, hour] = r.rows;
  expect(Buffer.compare(day!.key, hmac('registration_ip_day', ip))).toBe(0);
  expect(Buffer.compare(hour!.key, hmac('registration_ip_hour', ip))).toBe(0);
  expect(day!.window_start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
  expect(hour!.window_start.toISOString()).toBe('2026-12-01T05:00:00.000Z');
  for (const row of r.rows) {
    expect(row.key.length).toBe(32);
    expect(row.key.includes(Buffer.from(ip, 'utf8'))).toBe(false);
    expect(row.count).toBe(2);
    expect(row.updated_at.toISOString()).toBe('2026-12-01T05:59:59.999Z');
  }
  // 次の窓は別の行。
  clock.set('2026-12-01T06:00:00.000Z');
  await limiter.hit(REG, { ip });
  expect(await totalRows()).toBe(3);
});

const LOGIN = 'POST /api/v1/sessions';

test('TC-074 メールアドレスは大文字と小文字を同じに数える', async () => {
  const emails = ['test@example.invalid', 'TEST@example.invalid', 'Test@Example.Invalid'];
  for (let i = 0; i < 10; i++) {
    const r = await limiter.hit(LOGIN, { email: emails[i % 3], ip: `192.0.2.${100 + i}` });
    expect(r.limited).toBe(false);
  }
  expect(await limiter.hit(LOGIN, { email: 'TeSt@ExAmPlE.InVaLiD', ip: '192.0.2.120' })).toEqual({
    limited: true,
    rule: RATE_LIMIT_RULES.sessionsEmail,
  });
  expect(await countOf('sessions_email', 'test@example.invalid')).toBe(11);
  // 別のアドレスは別の数え。
  expect((await limiter.hit(LOGIN, { email: 'other@example.invalid', ip: '192.0.2.121' })).limited).toBe(false);
});

test('TC-074 IPv6 は /64 にまとめ、IPv4 はアドレスごと、IPv4 射影は IPv4 として数える', async () => {
  expect(normalizeIp('2001:db8:0:1::1')).toBe('2001:db8:0:1::/64');
  expect(normalizeIp('2001:DB8:0000:0001:ffff:ffff:ffff:ffff')).toBe('2001:db8:0:1::/64');
  expect(normalizeIp('2001:db8::')).toBe('2001:db8:0:0::/64');
  expect(normalizeIp('2001:db8:0:2::1')).toBe('2001:db8:0:2::/64');
  expect(normalizeIp('::ffff:192.0.2.1')).toBe('192.0.2.1');
  expect(normalizeIp('::ffff:c000:201')).toBe('192.0.2.1');
  expect(normalizeIp('192.0.2.1')).toBe('192.0.2.1');
  expect(normalizeIp('2001:db8:0:1::1.2.3.4')).toBe('2001:db8:0:1::/64');
  for (const bad of ['', 'not-an-ip', '192.0.2', '192.0.2.256', '2001:db8::1::2', 'gggg::1']) {
    expect(normalizeIp(bad), bad).toBeUndefined();
  }

  await limiter.hit(REG, { ip: '2001:db8:0:1::1' });
  await limiter.hit(REG, { ip: '2001:DB8:0:1:abcd::2' });
  await limiter.hit(REG, { ip: '2001:db8:0:2::1' });
  await limiter.hit(REG, { ip: '192.0.2.1' });
  await limiter.hit(REG, { ip: '::ffff:192.0.2.1' });
  await limiter.hit(REG, { ip: '192.0.2.2' });
  expect(await countOf('registration_ip_hour', '2001:db8:0:1::/64')).toBe(2);
  expect(await countOf('registration_ip_hour', '2001:db8:0:2::/64')).toBe(1);
  expect(await countOf('registration_ip_hour', '192.0.2.1')).toBe(2);
  expect(await countOf('registration_ip_hour', '192.0.2.2')).toBe(1);
});

test('TC-074 入居の一覧と候補は同じ IP で合わせて数え、61 回目が当たる', async () => {
  const ip = '192.0.2.40';
  for (let i = 0; i < 30; i++) {
    expect((await limiter.hit('GET /api/v1/addresses/occupancy', { ip })).limited).toBe(false);
    expect((await limiter.hit('GET /api/v1/addresses/candidates', { ip })).limited).toBe(false);
  }
  expect(await limiter.hit('GET /api/v1/addresses/candidates', { ip })).toEqual({
    limited: true,
    rule: RATE_LIMIT_RULES.addressesIp,
  });
  expect(await countOf('addresses_ip', ip)).toBe(61);
  // 10 分の窓が変われば通る。
  clock.set('2026-12-01T00:20:00.000Z');
  expect((await limiter.hit('GET /api/v1/addresses/occupancy', { ip })).limited).toBe(false);
});

test('TC-074 既定の規則は住民 ID があれば住民ごと、なければ IP ごとに数え、301 回目が当たる', async () => {
  const resident = randomUUID();
  const ip = '192.0.2.50';
  for (let i = 0; i < 300; i++) {
    expect((await limiter.hit('default', { residentId: resident, ip })).limited).toBe(false);
  }
  expect(await limiter.hit('default', { residentId: resident, ip })).toEqual({
    limited: true,
    rule: RATE_LIMIT_RULES.default,
  });
  expect(await countOf('default', resident)).toBe(301);
  // 同じ IP でも住民 ID がなければ IP の数え。
  expect((await limiter.hit('default', { ip })).limited).toBe(false);
  expect(await countOf('default', ip)).toBe(1);
  // 住民 ID は大文字でも同じ住民。
  expect((await limiter.hit('default', { residentId: resident.toUpperCase() })).limited).toBe(true);
  expect(await countOf('default', resident)).toBe(302);
});

test('TC-074 ログインでメールアドレスの規則が超えたあとも、IP の規則を数える', async () => {
  const ip = '192.0.2.60';
  const email = 'test@example.invalid';
  for (let i = 0; i < 10; i++) expect((await limiter.hit(LOGIN, { email, ip })).limited).toBe(false);
  for (let i = 0; i < 5; i++) {
    expect(await limiter.hit(LOGIN, { email, ip })).toEqual({ limited: true, rule: RATE_LIMIT_RULES.sessionsEmail });
  }
  expect(await countOf('sessions_email', email)).toBe(15);
  expect(await countOf('sessions_ip', ip)).toBe(15);
});

test('TC-074 subjects を指定すると、その主体の種類の規則だけを数える', async () => {
  const ip = '192.0.2.65';
  const email = 'test@example.invalid';
  for (let i = 0; i < 50; i++) {
    expect((await limiter.hit(LOGIN, { ip }, { subjects: ['ip'] })).limited).toBe(false);
  }
  expect(await limiter.hit(LOGIN, { ip }, { subjects: ['ip'] })).toEqual({
    limited: true,
    rule: RATE_LIMIT_RULES.sessionsIp,
  });
  expect(await countOf('sessions_ip', ip)).toBe(51);
  expect(await totalRows()).toBe(1);
  for (let i = 0; i < 10; i++) {
    expect((await limiter.hit(LOGIN, { email }, { subjects: ['email'] })).limited).toBe(false);
  }
  expect(await limiter.hit(LOGIN, { email }, { subjects: ['email'] })).toEqual({
    limited: true,
    rule: RATE_LIMIT_RULES.sessionsEmail,
  });
  expect(await countOf('sessions_email', email)).toBe(11);
  expect(await countOf('sessions_ip', ip)).toBe(51);
  // 当たる規則がなければ何も書かない。数える規則の主体がなければ RateLimitError のまま。
  expect(await limiter.hit(REG, { ip }, { subjects: ['email'] })).toEqual({ limited: false });
  expect(await totalRows()).toBe(2);
  await expect(limiter.hit(LOGIN, { ip }, { subjects: ['email'] })).rejects.toBeInstanceOf(RateLimitError);
  await expect(limiter.hit(LOGIN, { ip })).rejects.toBeInstanceOf(RateLimitError);
});

test('TC-074 呼ぶ側のトランザクションを ROLLBACK しても数えは残る', async () => {
  const ip = '192.0.2.70';
  const tx = await pool.connect();
  try {
    await tx.query('BEGIN');
    expect((await limiter.hit(REG, { ip })).limited).toBe(false);
    await tx.query('ROLLBACK');
  } finally {
    tx.release();
  }
  expect(await countOf('registration_ip_hour', ip)).toBe(1);
  expect(await countOf('registration_ip_day', ip)).toBe(1);
});

test('TC-074 同時に 20 回呼んでも数えが欠けず、超えた数だけ当たる', async () => {
  const ip = '192.0.2.80';
  const email = 'test@example.invalid';
  const results = await Promise.all(Array.from({ length: 20 }, () => limiter.hit(LOGIN, { email, ip })));
  expect(results.filter((r) => r.limited)).toHaveLength(10);
  expect(await countOf('sessions_email', email)).toBe(20);
  expect(await countOf('sessions_ip', ip)).toBe(20);
});

test('TC-074 形の外の入力は RateLimitError で断り、1 行も書かず、メッセージに値を出さない', async () => {
  const cases: Array<[string, Record<string, string | undefined>, string]> = [
    ['GET /api/v1/unknown-route-example', { ip: '192.0.2.90' }, 'unknown-route-example'],
    [REG, {}, ''],
    [REG, { ip: 'not-an-ip-example' }, 'not-an-ip-example'],
    [LOGIN, { ip: '192.0.2.91' }, '192.0.2.91'],
    [LOGIN, { email: 'test@example.invalid' }, 'test@example.invalid'],
    ['POST /api/v1/sessions/current/reauthentication', { residentId: 'not-a-uuid-example' }, 'not-a-uuid-example'],
    ['PUT /api/v1/me/email', { ip: '192.0.2.92' }, '192.0.2.92'],
    ['default', { residentId: 'not-a-uuid-example', ip: '192.0.2.93' }, 'not-a-uuid-example'],
    ['toString', { ip: '192.0.2.94' }, '192.0.2.94'],
  ];
  for (const [route, input, value] of cases) {
    const err = await limiter.hit(route, input).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(err, route).toBeInstanceOf(RateLimitError);
    if (value !== '') expect((err as Error).message).not.toContain(value);
  }
  expect(await totalRows()).toBe(0);
  expect(() => createRateLimiter({ db: pool, clock, hmacKey: '' })).toThrow(RateLimitError);
});

test('TC-074 replyRateLimited は 429 rate_limited を返し、Retry-After と残りの数を返さない', async () => {
  const app = buildApp({ clock });
  app.get('/example-limited', async (_req, reply) => {
    const r = await limiter.hit('GET /api/v1/addresses/occupancy', { ip: '192.0.2.200' });
    if (r.limited) return replyRateLimited(reply);
    return { ok: true };
  });
  try {
    for (let i = 0; i < 60; i++) {
      expect((await app.inject({ method: 'GET', url: '/example-limited' })).statusCode).toBe(200);
    }
    const res = await app.inject({ method: 'GET', url: '/example-limited' });
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBeUndefined();
    const body = res.json() as { error: { code: string; message: string; details: unknown } };
    expect(Object.keys(body)).toEqual(['error']);
    expect(Object.keys(body.error).sort()).toEqual(['code', 'details', 'message']);
    expect(body.error.code).toBe('rate_limited');
    expect(body.error.message).not.toBe('');
    expect(body.error.details).toEqual({});
  } finally {
    await app.close();
  }
});
