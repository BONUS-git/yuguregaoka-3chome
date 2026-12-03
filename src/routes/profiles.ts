// GET /api/v1/profiles/{address}（api.md §7 F-01、FR-008、YGO-110）。セッションが要る。
// 確かめる順 [assumed]:
//   1. onRequest: 認証（401、SESSION_REQUIRED_BODY）→ 住民ごとの流量の制限（security.md §3.5 の 60 回／1 時間、429。
//      残りの数・Retry-After は返さない）。404 になる要求も数える。
//   2. 住所を解釈して引く（domain/residents/profiles.ts）。プロフィールがなければ、理由によらず同じ本文の 404
//      （NOT_FOUND_BODY、ADR-0084 の D16）。本人の住所でも 200。
// - 200 の本文は {address, nickname, bio} だけで、`Cache-Control: no-store` [assumed]。age は M1 では返さない（profiles.ts）。
// - 長い住所も認証のあと同じ 404 にするため、buildApp は maxParamLength を広げてある（app.ts）。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { getProfile } from '../domain/residents/profiles.js';
import { sendInternal, sendNotFound } from '../http/errors.js';
import { requireSession } from '../http/session-auth.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const ROUTE = 'GET /api/v1/profiles/{address}';

export interface ProfileRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
}

export function registerProfileRoutes(app: FastifyInstance, deps: ProfileRouteDeps): void {
  app.get<{ Params: { address: string } }>(
    '/api/v1/profiles/:address',
    {
      onRequest: [
        requireSession(deps),
        async (request, reply) => {
          if (!deps.rateLimiter) return sendInternal(reply);
          const limited = await deps.rateLimiter.hit(ROUTE, { residentId: request.residentId! });
          if (limited.limited) return replyRateLimited(reply);
          return undefined;
        },
      ],
    },
    async (request, reply) => {
      const profile = await getProfile(deps.db!, request.params.address);
      if (!profile) return sendNotFound(reply);
      return reply.code(200).header('cache-control', 'no-store').send(profile);
    },
  );
}
