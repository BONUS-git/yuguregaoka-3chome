// 住所の経路。どちらも認証なしで、Cookie を読まず、件数の項目を持たない（ADR-0014）。
// - GET /api/v1/addresses/candidates（api.md §7 F-01、FR-010、YGO-137）
// - GET /api/v1/addresses/occupancy（api.md §7 F-19、FR-115、ADR-0084 の D10・D13〜D15・D18、YGO-117）
// 確かめる順: onRequest のフックで流量の制限（429、認証なしの経路は最初。2 つの経路は規則 addresses_ip を共有し、
// IP ごとに合わせて 60 回／10 分。security.md §3.5・ADR-0088）→ 依存の有無（500）→ 本来の処理。
// 流量の制限がなければ数えられないので 500（依存の欠け）[assumed]。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import { pickCandidates } from '../domain/addresses/candidates.js';
import { listOccupancy } from '../domain/addresses/occupancy.js';
import { sendInternal } from '../http/errors.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const CANDIDATES_ROUTE = 'GET /api/v1/addresses/candidates';
const OCCUPANCY_ROUTE = 'GET /api/v1/addresses/occupancy';

export interface AddressRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
}

export function registerAddressRoutes(app: FastifyInstance, deps: AddressRouteDeps): void {
  const limitBy =
    (route: string) =>
    async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
      if (!deps.rateLimiter) return sendInternal(reply);
      const limited = await deps.rateLimiter.hit(route, { ip: request.ip });
      if (limited.limited) return replyRateLimited(reply);
      return undefined;
    };

  app.get('/api/v1/addresses/candidates', { onRequest: limitBy(CANDIDATES_ROUTE) }, async (_request, reply) => {
    if (!deps.db) return sendInternal(reply);
    const candidates = await pickCandidates(deps.db);
    return reply
      .code(200)
      .header('cache-control', 'no-store')
      .send({ candidates: candidates.map((address) => ({ address })) });
  });

  app.get('/api/v1/addresses/occupancy', { onRequest: limitBy(OCCUPANCY_ROUTE) }, async (_request, reply) => {
    if (!deps.db) return sendInternal(reply);
    const houses = await listOccupancy(deps.db);
    return reply.code(200).header('cache-control', 'no-store').send({ houses });
  });
}
