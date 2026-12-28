// セッションのテストの補助（YGO-115）。再認証・ログアウトの要求、sessions の行を DB から直に読むこと、
// 再認証の確かめを置いたテストだけの経路、トークンの発行と Bearer の要求（YGO-157）。値はどれも偽物（example.com・文書用の IP・偽の鍵の接頭辞）。
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type pg from 'pg';
import { expect } from 'vitest';
import { sessionTokenHash } from '../../src/domain/auth/sessions.js';
import { requireReauthentication, requireSession } from '../../src/http/session-auth.js';
import type { RateLimiter } from '../../src/rate-limit/limiter.js';
import { residentRateLimit } from '../../src/routes/sessions.js';
import { type TestApp, newTestIp } from './app.js';
import { TEST_HOST, TEST_ORIGIN, browserHeaders } from './csrf.js';

/** テストだけの経路のパス。本物のアプリにはない。 */
export const REAUTH_PROBE_PATH = '/test-only/reauth-probe';

/**
 * 再認証の要る経路の形をまねたテストだけの経路を足す（本物の経路 `PUT /api/v1/me/email`・`PUT /api/v1/me/password` の
 * 守りは TC-084 が確かめる）。
 * 順は ADR-0090 の D5 のとおり: 認証 → 流量の制限（`PUT /api/v1/me/email` の規則、住民ごと 3 回／1 時間）→ 再認証 → 処理。
 * 処理まで届いた回数を hits に数える（「何も変えない」を確かめる）。
 */
export function reauthProbe(): {
  hits: { count: number };
  extraRoutes: (app: FastifyInstance, deps: { db: pg.Pool; rateLimiter: RateLimiter }) => void;
} {
  const hits = { count: 0 };
  return {
    hits,
    extraRoutes: (app, deps) => {
      app.put(
        REAUTH_PROBE_PATH,
        {
          onRequest: [requireSession(deps), residentRateLimit(deps, 'PUT /api/v1/me/email')],
          preHandler: requireReauthentication(),
        },
        async (_request, reply) => {
          hits.count += 1;
          return reply.code(204).send();
        },
      );
    },
  };
}

function cookieHeaders(cookie?: string): Record<string, string> {
  return cookie === undefined ? {} : { cookie };
}

/** 状態を変える要求のヘッダ。Cookie があれば Origin と独自ヘッダも付ける（ADR-0123）。 */
function writeHeaders(cookie?: string): Record<string, string> {
  return cookie === undefined ? {} : browserHeaders(cookie);
}

/** テストだけの経路を呼ぶ。cookie を省くと Cookie のヘッダなし。 */
export function putProbe(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'PUT',
    url: REAUTH_PROBE_PATH,
    payload: { email: 'new-address@example.com' },
    headers: writeHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/**
 * POST /api/v1/sessions/current/reauthentication。payload が文字列ならそのまま送る（Content-Type は application/json）。
 * cookie を省くと Cookie のヘッダなし。
 */
export function postReauthentication(t: TestApp, payload: unknown, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions/current/reauthentication',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json', ...writeHeaders(cookie) },
    remoteAddress: newTestIp(),
  });
}

/** DELETE /api/v1/sessions/current。cookie を省くと Cookie のヘッダなし。 */
export function deleteCurrentSession(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'DELETE',
    url: '/api/v1/sessions/current',
    headers: writeHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/** GET /api/v1/sessions（YGO-116）。cookie を省くと Cookie のヘッダなし。 */
export function getSessions(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'GET',
    url: '/api/v1/sessions',
    headers: cookieHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/** DELETE /api/v1/sessions/{id}（YGO-116）。id は URL の符号化をして送る。cookie を省くと Cookie のヘッダなし。 */
export function deleteSession(t: TestApp, id: string, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'DELETE',
    url: `/api/v1/sessions/${encodeURIComponent(id)}`,
    headers: writeHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

export interface SessionRow {
  id: string;
  resident_id: string;
  token_hash: Buffer;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  reauthenticated_at: Date;
  invalidated_at: Date | null;
}

/** 要求の Cookie のヘッダの形（`__Host-session=<値>`）から、トークンの値を取り出す。 */
export function tokenOf(cookie: string): string {
  return cookie.slice(cookie.indexOf('=') + 1);
}

/** Cookie のトークンに当たる sessions の行を DB から直に読む。なければ undefined。 */
export async function sessionRowOf(db: pg.Pool, cookie: string): Promise<SessionRow | undefined> {
  const r = await db.query<SessionRow>(
    `SELECT id, resident_id, token_hash, created_at, last_seen_at, expires_at, reauthenticated_at, invalidated_at
       FROM sessions WHERE token_hash = $1`,
    [sessionTokenHash(tokenOf(cookie))],
  );
  return r.rows[0];
}

// ---- トークン（YGO-157、ADR-0116 の D8・D9） ----

export { TEST_HOST, TEST_ORIGIN };

/** POST /api/v1/session-tokens。payload が文字列ならそのまま送る。ip を省くと毎回別の IP。 */
export function postSessionToken(
  t: TestApp,
  payload: unknown,
  ip: string = newTestIp(),
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/session-tokens',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json', ...headers },
    remoteAddress: ip,
  });
}

/** 発行の 200 の本文からトークンを取り出す。 */
export function issuedToken(res: LightMyRequestResponse): string {
  expect(res.statusCode).toBe(200);
  const token = (res.json() as { token?: unknown }).token;
  expect(typeof token).toBe('string');
  return token as string;
}

/** `Authorization: Bearer <値>` のヘッダの値。 */
export function bearer(token: string): string {
  return `Bearer ${token}`;
}

export interface AuthedRequest {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  payload?: unknown;
  /** トークン（`Authorization: Bearer <値>` で送る）。 */
  token?: string;
  /** `Authorization` の値をそのまま送る（形の違いを確かめる）。token より先。 */
  authorization?: string;
  /** 要求の Cookie のヘッダ（`__Host-session=<値>`）。 */
  cookie?: string;
  /** `Origin` のヘッダ。省くと送らない。 */
  origin?: string;
  /** `X-Requested-With` のヘッダ。省くと送らない（Cookie だけの書き込みは ADR-0123 で断る）。 */
  requestedWith?: string;
  /** `Host` のヘッダ。省くと TEST_HOST。 */
  host?: string;
  ip?: string;
}

/** 認証の要る経路を、トークン・Cookie・Origin・Host を指定して呼ぶ。 */
export function authed(t: TestApp, r: AuthedRequest): Promise<LightMyRequestResponse> {
  const headers: Record<string, string> = { host: r.host ?? TEST_HOST };
  const authorization = r.authorization ?? (r.token === undefined ? undefined : bearer(r.token));
  if (authorization !== undefined) headers.authorization = authorization;
  if (r.cookie !== undefined) headers.cookie = r.cookie;
  // Cookie だけの書き込みは、省いても同じ起点の Origin と独自ヘッダを付ける（ADR-0123。断る側は TC-148 が直に送る）。
  const cookieWrite = authorization === undefined && r.cookie !== undefined && r.method !== 'GET';
  const origin = r.origin ?? (cookieWrite ? TEST_ORIGIN : undefined);
  const requestedWith = r.requestedWith ?? (cookieWrite ? 'XMLHttpRequest' : undefined);
  if (origin !== undefined) headers.origin = origin;
  if (requestedWith !== undefined) headers['x-requested-with'] = requestedWith;
  if (r.payload !== undefined) headers['content-type'] = 'application/json';
  return t.app.inject({
    method: r.method,
    url: r.url,
    headers,
    ...(r.payload === undefined
      ? {}
      : { payload: typeof r.payload === 'string' ? r.payload : JSON.stringify(r.payload) }),
    remoteAddress: r.ip ?? newTestIp(),
  });
}

/** トークンに当たる sessions の行を DB から直に読む。なければ undefined。 */
export async function sessionRowOfToken(db: pg.Pool, token: string): Promise<SessionRow | undefined> {
  const r = await db.query<SessionRow>(
    `SELECT id, resident_id, token_hash, created_at, last_seen_at, expires_at, reauthenticated_at, invalidated_at
       FROM sessions WHERE token_hash = $1`,
    [sessionTokenHash(token)],
  );
  return r.rows[0];
}

/** その住民の sessions の行の数。 */
export async function sessionCountOf(db: pg.Pool, residentId: string): Promise<number> {
  const r = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE resident_id = $1', [residentId]);
  return r.rows[0]!.n;
}
