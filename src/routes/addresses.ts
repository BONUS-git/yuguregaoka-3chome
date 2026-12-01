// GET /api/v1/addresses/candidates（api.md §7 F-01、FR-010）。認証なし。件数の項目を持たない。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { pickCandidates } from '../domain/addresses/candidates.js';
import { sendInternal } from '../http/errors.js';

export function registerAddressRoutes(app: FastifyInstance, deps: { db?: pg.Pool }): void {
  app.get('/api/v1/addresses/candidates', async (_request, reply) => {
    if (!deps.db) return sendInternal(reply);
    const candidates = await pickCandidates(deps.db);
    return reply
      .code(200)
      .header('cache-control', 'no-store')
      .send({ candidates: candidates.map((address) => ({ address })) });
  });
}
