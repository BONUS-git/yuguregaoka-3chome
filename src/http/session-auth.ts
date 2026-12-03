// 認証の要る経路の preHandler（YGO-098・YGO-115、api.md §4「認証は Fastify の preHandler で行う」）。
// - DB がなければ 500 `internal`（依存の欠け）。
// - Cookie の `__Host-session` がない・形が違う・セッションが通らなければ 401（http/errors.ts の SESSION_REQUIRED_BODY）。
// - 通れば request.residentId に住民の ID、request.sessionId にセッションの ID、request.reauthenticatedAt に
//   最後に再認証した時刻を入れる。どれも経路の中だけで使い、応答には出さない（api.md §5）。
// - requireReauthentication（YGO-115、ADR-0090 の D5）: requireSession と流量の制限のあとに置く。
//   reauthenticated_at が今から 10 分より前（ちょうど 10 分を含む）なら 401 `reauthentication_required` で何も変えない [assumed]。
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { authenticateSession } from '../domain/auth/authenticate.js';
import { REAUTHENTICATION_WINDOW_MS, sessionTokenFromCookie } from '../domain/auth/sessions.js';
import { sendInternal, sendReauthenticationRequired, sendSessionRequired } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** requireSession を通った要求の住民の ID。応答に出さない。 */
    residentId?: string;
    /** requireSession を通った要求のセッションの ID（sessions.id）。応答に出さない。 */
    sessionId?: string;
    /** requireSession を通った要求のセッションの reauthenticated_at。応答に出さない。 */
    reauthenticatedAt?: Date;
  }
}

export interface SessionAuthDeps {
  db?: pg.Pool;
}

export function requireSession(deps: SessionAuthDeps) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    const { db } = deps;
    if (!db) return sendInternal(reply);
    const token = sessionTokenFromCookie(request.headers.cookie);
    if (token === undefined) return sendSessionRequired(reply);
    const session = await authenticateSession({ db, clock: request.server.clock }, token);
    if (!session) return sendSessionRequired(reply);
    request.residentId = session.residentId;
    request.sessionId = session.sessionId;
    request.reauthenticatedAt = session.reauthenticatedAt;
    return undefined;
  };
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
