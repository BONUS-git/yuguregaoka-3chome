// GET /api/v1/me（api.md §7 F-02、FR-001・YGO-098）。セッションが要る（http/session-auth.ts の preHandler）。
// - 通れば 200・`Cache-Control: no-store`・本文 {address, nickname, bio}。住民の ID・居住の ID は返さない（api.md §5）。
// - セッションがない・切れたは 401（SESSION_REQUIRED_BODY）。今の居住記録がない住民も同じ 401 [assumed]。
// - age・birthday は YGO-113・YGO-114、PATCH /me は YGO-110、流量の制限は YGO-125 が足す。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { getMe } from '../domain/residents/me.js';
import { sendSessionRequired } from '../http/errors.js';
import { requireSession } from '../http/session-auth.js';

export interface MeRouteDeps {
  db?: pg.Pool;
}

export function registerMeRoutes(app: FastifyInstance, deps: MeRouteDeps): void {
  app.get('/api/v1/me', { preHandler: requireSession(deps) }, async (request, reply) => {
    // preHandler が db と residentId を確かめてある。
    const me = await getMe(deps.db!, request.residentId!);
    if (!me) return sendSessionRequired(reply);
    return reply.code(200).header('cache-control', 'no-store').send(me);
  });
}
