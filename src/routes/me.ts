// GET・PATCH /api/v1/me（api.md §7 F-02、FR-001・FR-008・FR-009、YGO-098・YGO-110）。セッションが要る（http/session-auth.ts）。
// GET /me:
// - 通れば 200・`Cache-Control: no-store`・本文 {address, nickname, bio, age, birthday}。age は時計で計算した今の年齢、
//   birthday は `MM-DD`（ADR-0093 の D3・D4、YGO-114）。住民の ID・居住の ID は返さない（api.md §5）。
// - セッションがない・切れたは 401（SESSION_REQUIRED_BODY）。今の居住記録がない住民も同じ 401 [assumed]。
// - 確かめる順（YGO-125）: onRequest で認証（401、数えない）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行、
//   表にないほかの経路と合わせて数える。429）→ 本処理。
// PATCH /me（YGO-110）。確かめる順 [assumed]:
//   1. onRequest（本文を読む前）: 認証（401）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行、429）。
//   2. 本文の形（domain/residents/me.ts の parseMePatch、400 `validation_failed`。`age`・`birthday` を含む知らないキーも 400）。
//   3. 絵文字（同じ parseMePatch、FR-124・YGO-111）。どれかの項目にあれば 400 `validation_failed` で、ほかの項目も変えない。
//   4. 更新（1 文）。200 の本文は {address, nickname, bio} で、`Cache-Control: no-store`。省いた項目は変えない。
//      年齢と誕生日は返さない（誕生日を返すのは GET /me だけ、ADR-0093 の D4）。
// - `reject` の段の 422 `content_rejected` は FR-126 の M のチケットが足す。
//
// PUT /me/email と PUT /me/password（FR-092・YGO-124、ADR-0090 の D5・D7、security.md §3.2・§3.4・§3.5）。
// 確かめる順（ADR-0090 の D5: 認証 → 流量の制限 → 再認証 → 入力の検証）[assumed]:
//   1. onRequest（本文を読む前）: 認証（401 `unauthenticated`、数えない）→ 流量の制限（429）→ 再認証（直近 10 分になければ
//      401 `reauthentication_required`）。読めない本文・400 になる本文・再認証の古い要求も数える。
//      規則は、PUT /me/email が住民ごと 3 回／1 時間（security.md §3.5 の表）、PUT /me/password は表にないので既定の行
//      （住民ごと 300 回／5 分、ほかの表にない経路と合わせて数える）。
//   2. 本文の形（400 `validation_failed`）。本文は `{"email": "<新しいアドレス>"}`（domain/auth/email.ts の isEmailInput）と
//      `{"password": "<新しいパスワード>"}` [assumed]。ほかのキーは見ない [assumed]。
//      新しいパスワードは checkPassword（security.md §3.2。短い・長い・辞書にあるは同じ 400）。
//   3. 依存（鍵・積む口・トークンの署名鍵）が欠けていれば 500。
//   4. PUT /me/email: domain/auth/email-change.ts。使用中のアドレスでも、送るときも、同じ 202・`Cache-Control: no-store`・
//      同じ本文 {"status":"accepted"}（ADR-0090 の D7）。確認が済むまで今のアドレスのまま。
//      PUT /me/password: domain/auth/password-change.ts。204・`Cache-Control: no-store`・本文なし。今のセッションのほかの行を消す。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { isEmailInput } from '../domain/auth/email.js';
import { requestEmailChange } from '../domain/auth/email-change.js';
import { changePassword } from '../domain/auth/password-change.js';
import { checkPassword } from '../domain/auth/password-policy.js';
import { getMe, parseMePatch, updateMe } from '../domain/residents/me.js';
import { sendInternal, sendSessionRequired, sendValidationFailed } from '../http/errors.js';
import { requireReauthentication, requireSession } from '../http/session-auth.js';
import type { Enqueue } from '../jobs/enqueue.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';
import { residentRateLimit } from './sessions.js';

export const ME_EMAIL_ROUTE = 'PUT /api/v1/me/email';

/** PUT /me/email の 202 の本文（使用中のアドレスでも同じ）[assumed]。 */
export const EMAIL_CHANGE_ACCEPTED_BODY = Object.freeze({ status: 'accepted' });

export interface MeRouteDeps {
  db?: pg.Pool;
  keys?: WebKeyProvider;
  rateLimiter?: RateLimiter;
  enqueue?: Enqueue;
  resetTokenSigningKey?: string;
}

/** PUT /me/email の本文の email。形が違えば undefined（400 `validation_failed`）。 */
export function parseEmailChangeBody(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email } = body as Record<string, unknown>;
  return isEmailInput(email) ? email : undefined;
}

/** PUT /me/password の本文の password。形が違えば undefined（400 `validation_failed`）。規則はここでは見ない。 */
export function parsePasswordChangeBody(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { password } = body as Record<string, unknown>;
  return typeof password === 'string' ? password : undefined;
}

export function registerMeRoutes(app: FastifyInstance, deps: MeRouteDeps): void {
  app.get(
    '/api/v1/me',
    { onRequest: [requireSession(deps), residentRateLimit(deps, 'default')] },
    async (request, reply) => {
      // onRequest が db と residentId を確かめてある。
      const me = await getMe(deps.db!, request.residentId!, app.clock);
      if (!me) return sendSessionRequired(reply);
      return reply.code(200).header('cache-control', 'no-store').send(me);
    },
  );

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

  app.put(
    '/api/v1/me/email',
    { onRequest: [requireSession(deps), residentRateLimit(deps, ME_EMAIL_ROUTE), requireReauthentication()] },
    async (request, reply) => {
      const email = parseEmailChangeBody(request.body);
      if (email === undefined) return sendValidationFailed(reply);
      const { db, keys, enqueue, resetTokenSigningKey } = deps;
      if (!db || !keys || !enqueue || !resetTokenSigningKey) return sendInternal(reply);
      await requestEmailChange({ db, keys, clock: app.clock, enqueue, resetTokenSigningKey }, request.residentId!, email);
      return reply.code(202).header('cache-control', 'no-store').send(EMAIL_CHANGE_ACCEPTED_BODY);
    },
  );

  app.put(
    '/api/v1/me/password',
    { onRequest: [requireSession(deps), residentRateLimit(deps, 'default'), requireReauthentication()] },
    async (request, reply) => {
      const password = parsePasswordChangeBody(request.body);
      if (password === undefined || !checkPassword(password).ok) return sendValidationFailed(reply);
      const result = await changePassword(
        { db: deps.db!, clock: app.clock },
        { residentId: request.residentId!, sessionId: request.sessionId!, password },
      );
      if (result.kind === 'not_found') return sendSessionRequired(reply);
      return reply.code(204).header('cache-control', 'no-store').send();
    },
  );
}
