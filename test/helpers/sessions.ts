// セッションのテストの補助（YGO-115）。住民は登録の経路で作り、email_verified_at を DB に直に書いてからログインする
// （TC-023 と同じ手 [assumed]）。値は偽物（example.com・実行時に作るパスワード）。要求は inject だけ。
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type pg from 'pg';
import { expect } from 'vitest';
import { ADDRESS_POOL } from '../../src/domain/addresses/pool.js';
import { SESSION_COOKIE_NAME } from '../../src/domain/auth/sessions.js';
import { authenticate, rateLimitResident, requireReauthentication } from '../../src/http/auth.js';
import type { RateLimiter } from '../../src/rate-limit/limiter.js';
import { type TestApp, newTestIp, postRegistration, registrationBody } from './app.js';
import { residentAt } from './registrations.js';

export interface LoggedInResident {
  residentId: string;
  email: string;
  password: string;
  /** Cookie の値（セッションのトークン）。 */
  token: string;
}

let addressIndex = 7200;

/** Set-Cookie の値からセッションのトークンを取り出す。 */
export function tokenFromSetCookie(res: LightMyRequestResponse): string {
  const cookie = res.headers['set-cookie'];
  expect(typeof cookie).toBe('string');
  const m = new RegExp(`^${SESSION_COOKIE_NAME}=([A-Za-z0-9_-]{43});`).exec(cookie as string);
  expect(m).not.toBeNull();
  return m![1]!;
}

/** 同じ住民でもう一度ログインし、新しいセッションのトークンを返す。 */
export async function loginAgain(t: TestApp, r: { email: string; password: string }): Promise<string> {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions',
    payload: { email: r.email, password: r.password },
    remoteAddress: newTestIp(),
  });
  expect(res.statusCode).toBe(200);
  return tokenFromSetCookie(res);
}

/** 登録し、確認を済ませ（DB に直に書く）、ログインした住民。 */
export async function loggedInResident(t: TestApp): Promise<LoggedInResident> {
  addressIndex += 1;
  const address = ADDRESS_POOL[addressIndex]!;
  const body = registrationBody(address);
  const res = await postRegistration(t, body);
  expect(res.statusCode).toBe(201);
  const residentId = await residentAt(t.db, address);
  expect(residentId).toEqual(expect.any(String));
  await t.db.query('UPDATE credentials SET email_verified_at = $2 WHERE resident_id = $1', [residentId, t.clock.now()]);
  const token = await loginAgain(t, body);
  return { residentId: residentId!, email: body.email, password: body.password, token };
}

/** 要求の Cookie ヘッダ。 */
export function cookieHeader(token: string): { cookie: string } {
  return { cookie: `${SESSION_COOKIE_NAME}=${token}` };
}

export interface SessionDbRow {
  id: string;
  token_hash: Buffer;
  resident_id: string;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  reauthenticated_at: Date;
  second_factor_at: Date | null;
  invalidated_at: Date | null;
}

/** トークンの sessions の行（token_hash で引く）。なければ undefined。 */
export async function sessionRow(db: pg.Pool, token: string): Promise<SessionDbRow | undefined> {
  const r = await db.query<SessionDbRow>(
    `SELECT * FROM sessions WHERE token_hash = sha256(convert_to($1, 'UTF8'))`,
    [token],
  );
  return r.rows[0];
}

/** 住民の sessions の行の数。 */
export async function sessionCount(db: pg.Pool, residentId: string): Promise<number> {
  const r = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE resident_id = $1', [
    residentId,
  ]);
  return r.rows[0]!.n;
}

/** rate_limit_buckets の count の合計。 */
export async function bucketCountSum(db: pg.Pool): Promise<number> {
  const r = await db.query<{ n: number }>('SELECT coalesce(sum(count), 0)::int AS n FROM rate_limit_buckets');
  return r.rows[0]!.n;
}

/** テストの中だけの経路の URL。 */
export const TEST_AUTHENTICATED_URL = '/test-only/authenticated';
export const TEST_REAUTH_REQUIRED_URL = '/test-only/reauthentication-required';

/**
 * テストの中だけの経路を足す（buildTestApp の routes に渡す）。
 * - GET /test-only/authenticated: authenticate だけ。通れば 200 と住民 ID。
 * - POST /test-only/reauthentication-required: authenticate・既定の流量の制限・requireReauthentication。
 *   ハンドラが呼ばれた回数を calls に数える（401 で何も変えないことを確かめる）。
 * 再認証の要る本物の経路（PUT /api/v1/me/password ほか）は YGO-124 が作る。
 */
export function testOnlyRoutes(calls: { n: number }) {
  return (app: FastifyInstance, deps: { db: pg.Pool; rateLimiter: RateLimiter }): void => {
    app.get(TEST_AUTHENTICATED_URL, { onRequest: [authenticate(deps)] }, async (request) => ({
      resident_id: request.auth!.residentId,
    }));
    app.post(
      TEST_REAUTH_REQUIRED_URL,
      { onRequest: [authenticate(deps), rateLimitResident(deps, 'default')], preHandler: [requireReauthentication] },
      async (_request, reply) => {
        calls.n += 1;
        return reply.code(204).send();
      },
    );
  };
}
