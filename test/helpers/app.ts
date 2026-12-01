// 経路のテストの補助（YGO-090）。DATABASE_URL は test/setup.ts がファイルごとの DB を指して組み立てる。
// 鍵・パスワードなどの値はファイルに書かず、実行時に作る:
// - 鍵輪は偽の鍵の接頭辞（YGO-085 の FAKE_KEY_PREFIX）から組み立てる。
// - パスワードは randomBytes、メールアドレスは randomUUID と example.com で作る。
// - 時刻は偽の時計（YGO-080）。
import { randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { FAKE_KEY_PREFIX, type WebKeyProvider, createWebKeyProvider } from '../../src/adapters/keys/index.js';
import { buildApp } from '../../src/app.js';
import { FakeClock } from '../../src/clock.js';

/** テストの偽の時計の始まり（JST の 2026-12-01 9:00）。 */
export const TEST_START = '2026-12-01T09:00:00+09:00';

export interface TestApp {
  app: FastifyInstance;
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: FakeClock;
  close(): Promise<void>;
}

/** 偽の鍵の KeyProvider（版 1 だけ）。鍵輪の文字列は接頭辞から実行時に組み立てる。 */
export function fakeWebKeys(): WebKeyProvider {
  return createWebKeyProvider({
    emailKeyring: [FAKE_KEY_PREFIX, 'email', '1'].join(':'),
    emailKeyCurrentVersion: 1,
    emailHmacKeyring: [FAKE_KEY_PREFIX, 'email_hmac', '1'].join(':'),
    emailHmacKeyCurrentVersion: 1,
  });
}

export async function buildTestApp(): Promise<TestApp> {
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 4 });
  const keys = fakeWebKeys();
  const clock = new FakeClock(TEST_START);
  const app = buildApp({ clock, db, keys });
  await app.ready();
  return {
    app,
    db,
    keys,
    clock,
    close: async () => {
      await app.close();
      await db.end();
    },
  };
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

/** 4 表の行数。 */
export async function countRows(db: pg.Pool): Promise<Record<string, number>> {
  const r = await db.query<{ t: string; n: number }>(
    `SELECT 'residents' AS t, count(*)::int AS n FROM residents
     UNION ALL SELECT 'credentials', count(*)::int FROM credentials
     UNION ALL SELECT 'addresses', count(*)::int FROM addresses
     UNION ALL SELECT 'tenancies', count(*)::int FROM tenancies`,
  );
  return Object.fromEntries(r.rows.map((x) => [x.t, x.n]));
}
