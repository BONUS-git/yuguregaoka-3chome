// GET /api/v1/addresses/candidates（api.md §7 F-01、FR-010）。認証なし。件数の項目を持たない。
// 確かめる順（YGO-137）: onRequest のフックで流量の制限（429、認証なしの経路は最初。規則は入居の一覧と
// 合わせて数える addresses_ip、IP ごとに 60 回／10 分。security.md §3.5・ADR-0088）→ 依存の有無（500）→ 候補。
// 流量の制限がなければ数えられないので 500（依存の欠け）[assumed]。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { pickCandidates } from '../domain/addresses/candidates.js';
import { sendInternal } from '../http/errors.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const ROUTE = 'GET /api/v1/addresses/candidates';

export interface AddressRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
}

export function registerAddressRoutes(app: FastifyInstance, deps: AddressRouteDeps): void {
  app.get(
    '/api/v1/addresses/candidates',
    {
      onRequest: async (request, reply) => {
        if (!deps.rateLimiter) return sendInternal(reply);
        const limited = await deps.rateLimiter.hit(ROUTE, { ip: request.ip });
        if (limited.limited) return replyRateLimited(reply);
      },
    },
    async (_request, reply) => {
      if (!deps.db) return sendInternal(reply);
      const candidates = await pickCandidates(deps.db);
      return reply
        .code(200)
        .header('cache-control', 'no-store')
        .send({ candidates: candidates.map((address) => ({ address })) });
    },
  );
}
