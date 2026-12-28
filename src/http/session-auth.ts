// 認証の要る経路のフック（YGO-098・YGO-115・YGO-157、api.md §4。M1 の経路はどれも onRequest に置き、本文を読む前に確かめる）。
// - DB がなければ 500 `internal`（依存の欠け）。
// - Cookie の `__Host-session` か `Authorization: Bearer <トークン>`（ADR-0116 の D1・D9）で認証する。
//   `Authorization` があれば DB を引く前に D9 の断る条件（Cookie もある・形が違う・`Origin` が要求の `Host` と同じ起点でない）を
//   確かめる。断った要求は流量の制限（このあとの onRequest）に届かず数えない。DB を引かないので last_seen_at も書かない。
// - 状態を変える経路では、これより先に cookie-csrf.ts の検査が動く（Cookie だけの要求の Origin・独自ヘッダ。ADR-0123）。
// - 値がない・形が違う・セッションが通らなければ 401（http/errors.ts の SESSION_REQUIRED_BODY。Cookie とトークンで同じ本文）。
// - 通れば request.residentId に住民の ID、request.sessionId にセッションの ID、request.reauthenticatedAt に
//   最後に再認証した時刻を入れる。どれも経路の中だけで使い、応答には出さない（api.md §5）。
// - residentRateLimit（YGO-225・G-105）: 認証のあとに置く住民ごとの流量の制限。認証を要する経路はどれもこれを使う。
// - ipRateLimit（YGO-226・G-106）: 認証なしの経路の IP ごとの流量の制限。emailToCount は数えに使うメールアドレスの取り出し。
// - requireReauthentication（YGO-115、ADR-0090 の D5）: requireSession と流量の制限のあとに置く。
//   reauthenticated_at が今から 10 分より前（ちょうど 10 分を含む）なら 401 `reauthentication_required` で何も変えない [assumed]。
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { authenticateSession } from '../domain/auth/authenticate.js';
import {
  REAUTHENTICATION_WINDOW_MS,
  bearerTokenFromAuthorization,
  hasSessionCookie,
  sameOriginAsHost,
  sessionTokenFromCookie,
} from '../domain/auth/sessions.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';
import type { RateLimitSubject } from '../rate-limit/rules.js';
import { sendInternal, sendReauthenticationRequired, sendSessionRequired } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** requireSession を通った要求の住民の ID。応答に出さない。 */
    residentId?: string;
    /** requireSession を通った要求のセッションの ID（sessions.id）。応答に出さない。 */
    sessionId?: string;
    /** requireSession を通った要求のセッションの reauthenticated_at。応答に出さない。 */
    reauthenticatedAt?: Date;
    /** requireSession を通った要求の持ち方（Cookie かトークン、ADR-0116 の D1）。ログアウトの Set-Cookie を分ける（D10）。 */
    authKind?: AuthKind;
  }
}

export type AuthKind = 'cookie' | 'token';

export interface SessionAuthDeps {
  db?: pg.Pool;
}

/**
 * 要求から、セッションを引く値と持ち方を取り出す（ADR-0116 の D9）。断るときは undefined（DB を引かない）。
 * - `Authorization` があれば: Cookie もある・`Bearer <値>` の形でない・`Origin` があり要求の `Host` と同じ起点でない、の
 *   どれかで断る。`Origin` を比べる `Host` は要求の `host` ヘッダ [assumed]。
 * - なければ Cookie の `__Host-session`（今までの Cookie の道）。
 */
export function sessionCredentialOf(request: FastifyRequest): { kind: AuthKind; token: string } | undefined {
  const { authorization, cookie, origin } = request.headers;
  if (authorization === undefined) {
    const token = sessionTokenFromCookie(cookie);
    return token === undefined ? undefined : { kind: 'cookie', token };
  }
  if (hasSessionCookie(cookie)) return undefined;
  const bearer = bearerTokenFromAuthorization(authorization);
  if (bearer.kind !== 'ok') return undefined;
  if (origin !== undefined && !sameOriginAsHost(origin, request.headers.host)) return undefined;
  return { kind: 'token', token: bearer.token };
}

const sessionHooks = new WeakSet<object>();

/** requireSession が返した関数か（cookie-csrf.ts が、当てる経路を見分ける。ADR-0123 の D1）。 */
export function isSessionHook(fn: unknown): boolean {
  return typeof fn === 'function' && sessionHooks.has(fn);
}

export function requireSession(deps: SessionAuthDeps) {
  const hook = async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    const { db } = deps;
    if (!db) return sendInternal(reply);
    const credential = sessionCredentialOf(request);
    if (credential === undefined) return sendSessionRequired(reply);
    const session = await authenticateSession({ db, clock: request.server.clock }, credential.token);
    if (!session) return sendSessionRequired(reply);
    request.residentId = session.residentId;
    request.sessionId = session.sessionId;
    request.reauthenticatedAt = session.reauthenticatedAt;
    request.authKind = credential.kind;
    return undefined;
  };
  sessionHooks.add(hook);
  return hook;
}

/** 認証のあとに置く流量の制限の onRequest（住民ごと）。route は rules.ts の経路のキー。 */
export function residentRateLimit(deps: { rateLimiter?: RateLimiter }, route: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    if (!deps.rateLimiter) return sendInternal(reply);
    const limited = await deps.rateLimiter.hit(route, { residentId: request.residentId! });
    if (limited.limited) return replyRateLimited(reply);
    return undefined;
  };
}

/**
 * 認証なしの経路の onRequest に置く流量の制限（IP ごと。YGO-226・G-106）。route は rules.ts の経路のキー。
 * subjects を渡したときだけ、その主体の規則だけを数える（ログイン・確認の依頼は ['ip']。メールアドレスの規則はハンドラで数える）。
 */
export function ipRateLimit(deps: { rateLimiter?: RateLimiter }, route: string, subjects?: readonly RateLimitSubject[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    if (!deps.rateLimiter) return sendInternal(reply);
    const limited =
      subjects === undefined
        ? await deps.rateLimiter.hit(route, { ip: request.ip })
        : await deps.rateLimiter.hit(route, { ip: request.ip }, { subjects });
    if (limited.limited) return replyRateLimited(reply);
    return undefined;
  };
}

/** 数えに使うメールアドレス。本文に空白でない email の文字列がなければ undefined（メールアドレスの規則を数えない）。 */
export function emailToCount(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email } = body as Record<string, unknown>;
  return typeof email === 'string' && email.trim() !== '' ? email : undefined;
}

/** 再認証が直近 10 分以内か（ちょうど 10 分は満たさない）。 */
export function isRecentlyReauthenticated(reauthenticatedAt: Date, now: Date): boolean {
  return now.getTime() - reauthenticatedAt.getTime() < REAUTHENTICATION_WINDOW_MS;
}

/** 再認証の要る経路の確かめ。requireSession のあとに置く（認証を通っていなければ 401 `unauthenticated`）。 */
export function requireReauthentication() {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    const at = request.reauthenticatedAt;
    if (request.residentId === undefined || at === undefined) return sendSessionRequired(reply);
    if (!isRecentlyReauthenticated(at, request.server.clock.now())) return sendReauthenticationRequired(reply);
    return undefined;
  };
}
