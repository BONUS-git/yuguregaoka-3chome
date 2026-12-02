// 認証の要る経路のフック（YGO-115、FR-098、ADR-0090 の D1・D5、api.md §4、security.md §3.3・§3.4）。
// 確かめる順（ADR-0090 の D5）: 認証（authenticate、onRequest）→ 流量の制限（rateLimitResident、onRequest）
// → ロールと二要素認証（admin の経路。作る M で足す）→ 再認証（requireReauthentication、preHandler）→ 入力の検証（ハンドラ）。
// 認証と流量の制限は本文を読む前（onRequest）に確かめるので、読めない本文の要求も 401・429 にし、数えから漏らさない。
// 再認証の要る経路（PUT /api/v1/me/password・PUT /api/v1/me/email ほか）は、それを作るチケット（YGO-124 ほか）が
// requireReauthentication を preHandler につなぐ。
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { type AuthSession, authenticateSession, isReauthenticated, readSessionToken } from '../domain/auth/sessions.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';
import { sendInternal, sendReauthenticationRequired, sendSessionUnauthenticated } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** 認証を通った今のセッション。authenticate のフックを通る前と、認証のない経路では null。 */
    auth: AuthSession | null;
  }
}

export type AuthHook = (request: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply | undefined>;

/**
 * Cookie のセッションを確かめる onRequest のフック。db がなければ 500。Cookie がない・形の外・行がない・
 * 切れた・無効なら、どれも同じ 401 `unauthenticated`（http/errors.ts の SESSION_UNAUTHENTICATED_BODY）。
 */
export function authenticate(deps: { db?: pg.Pool }): AuthHook {
  return async (request, reply) => {
    const { db } = deps;
    if (!db) return sendInternal(reply);
    const token = readSessionToken(request.headers.cookie);
    if (token === undefined) return sendSessionUnauthenticated(reply);
    const session = await authenticateSession({ db, clock: request.server.clock }, token);
    if (!session) return sendSessionUnauthenticated(reply);
    request.auth = session;
    return undefined;
  };
}

/**
 * 認証のすぐあとに、住民 ID で流量の制限を数える onRequest のフック（ADR-0088・ADR-0090 の D5）。
 * route は rate-limit/rules.ts の経路のキー。表にない経路は 'default'。流量の制限がなければ 500、超えれば 429。
 */
export function rateLimitResident(deps: { rateLimiter?: RateLimiter }, route: string): AuthHook {
  return async (request, reply) => {
    const { rateLimiter } = deps;
    const session = request.auth;
    if (!rateLimiter || !session) return sendInternal(reply);
    const limited = await rateLimiter.hit(route, { residentId: session.residentId, ip: request.ip });
    if (limited.limited) return replyRateLimited(reply);
    return undefined;
  };
}

/**
 * 再認証の要る経路の preHandler のフック（ADR-0090 の D5）。直近 10 分以内に再認証していなければ
 * 401 `reauthentication_required` を返し、ハンドラを呼ばない（何も変えない）。authenticate のあとにつなぐ。
 */
export const requireReauthentication: AuthHook = async (request, reply) => {
  const session = request.auth;
  if (!session) return sendInternal(reply);
  if (!isReauthenticated(session, request.server.clock.now())) return sendReauthenticationRequired(reply);
  return undefined;
};
