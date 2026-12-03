// GET・PATCH /api/v1/me（api.md §7 F-02、FR-001・FR-008・FR-009、YGO-098・YGO-110）。セッションが要る（http/session-auth.ts）。
// GET /me:
// - 通れば 200・`Cache-Control: no-store`・本文 {address, nickname, bio, age, birthday}。age は時計で計算した今の年齢、
//   birthday は `MM-DD`（ADR-0093 の D3・D4、YGO-114）。住民の ID・居住の ID は返さない（api.md §5）。
// - セッションがない・切れたは 401（SESSION_REQUIRED_BODY）。今の居住記録がない住民も同じ 401 [assumed]。
// - GET /me の流量の制限は YGO-125 が足す。
// PATCH /me（YGO-110）。確かめる順 [assumed]:
//   1. onRequest（本文を読む前）: 認証（401）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行、429）。
//   2. 本文の形（domain/residents/me.ts の parseMePatch、400 `validation_failed`。`age`・`birthday` を含む知らないキーも 400）。
//   3. 絵文字（同じ parseMePatch、FR-124・YGO-111）。どれかの項目にあれば 400 `validation_failed` で、ほかの項目も変えない。
//   4. 更新（1 文）。200 の本文は {address, nickname, bio} で、`Cache-Control: no-store`。省いた項目は変えない。
//      年齢と誕生日は返さない（誕生日を返すのは GET /me だけ、ADR-0093 の D4）。
// - `reject` の段の 422 `content_rejected` は FR-126 の M のチケットが足す。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { getMe, parseMePatch, updateMe } from '../domain/residents/me.js';
import { sendInternal, sendSessionRequired, sendValidationFailed } from '../http/errors.js';
import { requireSession } from '../http/session-auth.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

export interface MeRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
}

export function registerMeRoutes(app: FastifyInstance, deps: MeRouteDeps): void {
  app.get('/api/v1/me', { preHandler: requireSession(deps) }, async (request, reply) => {
    // preHandler が db と residentId を確かめてある。
    const me = await getMe(deps.db!, request.residentId!, app.clock);
    if (!me) return sendSessionRequired(reply);
    return reply.code(200).header('cache-control', 'no-store').send(me);
  });

  app.patch(
    '/api/v1/me',
    {
      onRequest: [
        requireSession(deps),
        async (request, reply) => {
          if (!deps.rateLimiter) return sendInternal(reply);
          const limited = await deps.rateLimiter.hit('default', { residentId: request.residentId! });
          if (limited.limited) return replyRateLimited(reply);
          return undefined;
        },
      ],
    },
    async (request, reply) => {
      const patch = parseMePatch(request.body);
      if (patch === undefined) return sendValidationFailed(reply);
      const me = await updateMe(deps.db!, request.residentId!, patch);
      if (!me) return sendSessionRequired(reply);
      return reply.code(200).header('cache-control', 'no-store').send(me);
    },
  );
}
