// 認証の要る経路の preHandler（YGO-098、api.md §4「認証は Fastify の preHandler で行う」）。
// - DB がなければ 500 `internal`（依存の欠け）。
// - Cookie の `__Host-session` がない・形が違う・セッションが通らなければ 401（http/errors.ts の SESSION_REQUIRED_BODY）。
// - 通れば request.residentId に住民の ID を入れる。ID は経路の中だけで使い、応答には出さない（api.md §5）。
import type { FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { authenticateSession } from '../domain/auth/authenticate.js';
import { sessionTokenFromCookie } from '../domain/auth/sessions.js';
import { sendInternal, sendSessionRequired } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** requireSession を通った要求の住民の ID。応答に出さない。 */
    residentId?: string;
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
    return undefined;
  };
}
