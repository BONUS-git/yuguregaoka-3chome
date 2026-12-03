// 経路のテストの補助（YGO-090・YGO-094）。DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。
// 鍵・パスワードなどの値はファイルに書かず、実行時に作る:
// - 鍵輪は偽の鍵の接頭辞（YGO-085 の FAKE_KEY_PREFIX）から組み立てる。
// - トークンの署名鍵と流量の制限の HMAC の鍵は、偽の鍵の接頭辞と randomUUID から実行時に組み立てる。
// - パスワードは randomBytes、メールアドレスは randomUUID と example.com で作る。
// - IP は文書用の範囲（2001:db8::/32）。呼ぶたびに別の /64 にする。
// - 時刻は偽の時計（YGO-080）。
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import PgBoss from 'pg-boss';
import { FAKE_KEY_PREFIX, type WebKeyProvider, createWebKeyProvider } from '../../src/adapters/keys/index.js';
import { buildApp } from '../../src/app.js';
import { FakeClock } from '../../src/clock.js';
import { type Enqueue, createEnqueue } from '../../src/jobs/enqueue.js';
import { type RateLimiter, createRateLimiter } from '../../src/rate-limit/limiter.js';

/** テストの偽の時計の始まり（JST の 2026-12-01 9:00）。 */
export const TEST_START = '2026-12-01T09:00:00+09:00';

export interface TestApp {
  app: FastifyInstance;
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: FakeClock;
  /** トークンの署名鍵（RESET_TOKEN_SIGNING_KEY の偽の値）。 */
  resetTokenSigningKey: string;
  close(): Promise<void>;
}

export interface TestAppOptions {
  /** 積む口を差し替える（積むのが失敗したときを確かめる）。省くと本物の積む口。 */
  enqueue?: (real: Enqueue) => Enqueue;
  /** buildApp のあと ready の前に、テストだけの経路を足す（本物のアプリにはない経路。YGO-115）。 */
  extraRoutes?: (app: FastifyInstance, deps: { db: pg.Pool; rateLimiter: RateLimiter }) => void;
  /** KeyProvider を差し替える（HMAC の鍵の入れ替えのあいだを確かめる、YGO-138）。省くと fakeWebKeys()。 */
  keys?: WebKeyProvider;
}

export interface FakeWebKeysOptions {
  /** HMAC の鍵輪に入れる版（既定は [1]）。 */
  hmacVersions?: readonly number[];
  /** HMAC のいま使う版（既定は 1）。 */
  hmacCurrent?: number;
}

/**
 * 偽の鍵の KeyProvider（既定は版 1 だけ）。鍵輪の文字列は接頭辞から実行時に組み立てる。
 * 偽の鍵は項目の文字列の SHA-256 なので、同じ版の鍵はどの鍵輪でも同じになる。
 */
export function fakeWebKeys(opts: FakeWebKeysOptions = {}): WebKeyProvider {
  const hmacVersions = opts.hmacVersions ?? [1];
  return createWebKeyProvider({
    emailKeyring: [FAKE_KEY_PREFIX, 'email', '1'].join(':'),
    emailKeyCurrentVersion: 1,
    emailHmacKeyring: hmacVersions.map((v) => [FAKE_KEY_PREFIX, 'email_hmac', String(v)].join(':')).join(','),
    emailHmacKeyCurrentVersion: opts.hmacCurrent ?? 1,
  });
}

/** 用途ごとの偽の鍵の文字列。実行のたびに違う。 */
export function fakeSecret(purpose: string): string {
  return [FAKE_KEY_PREFIX, purpose, randomUUID()].join(':');
}

export async function buildTestApp(opts: TestAppOptions = {}): Promise<TestApp> {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  const keys = opts.keys ?? fakeWebKeys();
  const clock = new FakeClock(TEST_START);
  // start() はしない。send は渡した接続だけを使うので、pg-boss 自身の接続は開かない（TC-071）。
  const boss = new PgBoss({ connectionString: process.env.DATABASE_URL, migrate: false, supervise: false, schedule: false });
  const real = createEnqueue(boss);
  const enqueue = opts.enqueue ? opts.enqueue(real) : real;
  const rateLimiter = createRateLimiter({ db, clock, hmacKey: fakeSecret('rate_limit_hmac') });
  const resetTokenSigningKey = fakeSecret('reset_token_signing');
  const app = buildApp({ clock, db, keys, rateLimiter, enqueue, resetTokenSigningKey });
  opts.extraRoutes?.(app, { db, rateLimiter });
  await app.ready();
  return {
    app,
    db,
    keys,
    clock,
    resetTokenSigningKey,
    close: async () => {
      await app.close();
      await db.end();
    },
  };
}

let ipCounter = 0;

/** 呼ぶたびに別の /64 の、文書用の範囲の IPv6 アドレス（流量の制限の数えを分ける）。 */
export function newTestIp(): string {
  ipCounter += 1;
  return `2001:db8:${(ipCounter & 0xffff).toString(16)}::1`;
}

/** 登録の要求を送る。ip を省くと毎回別の IP（同じファイルで何度登録しても 429 に当たらない）。 */
export function postRegistration(t: TestApp, payload: object, ip: string = newTestIp()): Promise<LightMyRequestResponse> {
  return t.app.inject({ method: 'POST', url: '/api/v1/registrations', payload, remoteAddress: ip });
}

/** 登録の要求を、そのままの文字列の本文と Content-Type で送る（読めない本文の扱いを確かめる）。 */
export function postRawRegistration(
  t: TestApp,
  raw: string,
  contentType: string,
  ip: string = newTestIp(),
): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/registrations',
    payload: raw,
    headers: { 'content-type': contentType },
    remoteAddress: ip,
  });
}

/** 実行のたびに違う、12 文字以上のパスワード。 */
export function newPassword(): string {
  return randomBytes(24).toString('base64url');
}

/** 実行のたびに違う、example.com のメールアドレス。 */
export function newEmail(): string {
  return `resident-${randomUUID()}@example.com`;
}

export interface RegistrationBody {
  address: string;
  email: string;
  password: string;
  age: number;
  birthday: string;
}

/** 登録の要求の本文。メールアドレスとパスワードは毎回新しく作る。 */
export function registrationBody(address: string, over: Partial<RegistrationBody> = {}): RegistrationBody {
  return { address, email: newEmail(), password: newPassword(), age: 30, birthday: '04-01', ...over };
}

/** 登録が書く 5 表の行数。 */
export async function countRows(db: pg.Pool): Promise<Record<string, number>> {
  const r = await db.query<{ t: string; n: number }>(
    `SELECT 'residents' AS t, count(*)::int AS n FROM residents
     UNION ALL SELECT 'credentials', count(*)::int FROM credentials
     UNION ALL SELECT 'addresses', count(*)::int FROM addresses
     UNION ALL SELECT 'tenancies', count(*)::int FROM tenancies
     UNION ALL SELECT 'auth_tokens', count(*)::int FROM auth_tokens`,
  );
  return Object.fromEntries(r.rows.map((x) => [x.t, x.n]));
}

export interface MailJob {
  id: string;
  data: Record<string, unknown>;
  singleton_key: string | null;
}

/** 積まれた J18 `mail.send` のジョブ（作った順）。 */
export async function mailJobs(db: pg.Pool): Promise<MailJob[]> {
  const r = await db.query<MailJob>(
    `SELECT id, data, singleton_key FROM pgboss.job WHERE name = 'mail.send' ORDER BY created_on, id`,
  );
  return r.rows;
}
