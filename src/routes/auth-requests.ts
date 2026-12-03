// POST /api/v1/email-verification-requests（確認のメールの送り直し）と POST /api/v1/password-reset-requests
// （パスワードの再設定の依頼）（api.md §7 F-02、FR-091・FR-092・YGO-120、ADR-0080 の D4・D7、ADR-0087 の D2）。認証なし。
// ハンドラは入力を確かめてドメインの関数を呼ぶだけ。2 つの経路は同じ形で、1 つの関数で登録する。
// 確かめる順（routes/sessions.ts のログインと同じ）:
//   1. onRequest のフック（本文を読む前）: 流量の制限がなければ 500（依存の欠け）。IP ごとの規則を数え、超えていれば 429。
//      JSON として読めない本文・JSON でない Content-Type の要求も数える（ADR-0088 の D2・D3、security.md §3.5）。
//   2. ハンドラ: 本文に空白でない email の文字列があれば、メールアドレスごとの規則を数え、超えていれば 429。
//      大文字と小文字の違いは流量の制限が小文字にそろえて同じに数える。email の文字列がない要求ではこの規則を数えない [assumed]。
//   3. 本文は `{"email": "<アドレス>"}` [assumed]。オブジェクトでない・email が形に合わない（domain/auth/email.ts の
//      isEmailInput）なら 400 `validation_failed`。ほかのキーは見ない [assumed]。
//   4. DB・鍵・積む口・トークンの署名鍵が欠けていれば 500。
//   5. ドメインの関数: 送るときだけトークンの行と J18 を書く。アドレスがない・確認済み・未確認・期限切れのどれでも、
//      同じ 202・`Cache-Control: no-store`・同じ本文 ACCEPTED_BODY で、Set-Cookie は返さない（ADR-0080 の D4）。
// 400・429 では何も書かない（流量の制限の数えのほか）。429 の本文は住民の有無によらず同じ（http の 1 つの定数）。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。
// 規則の値の網羅的な確かめ（TC-031）は YGO-125。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { isEmailInput } from '../domain/auth/email.js';
import { requestEmailVerification } from '../domain/auth/email-verification-request.js';
import type { MailTokenRequestDeps, MailTokenRequestResult } from '../domain/auth/mail-token-request.js';
import { requestPasswordReset } from '../domain/auth/password-reset-request.js';
import { sendInternal, sendValidationFailed } from '../http/errors.js';
import type { Enqueue } from '../jobs/enqueue.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

export const EMAIL_VERIFICATION_REQUESTS_ROUTE = 'POST /api/v1/email-verification-requests';
export const PASSWORD_RESET_REQUESTS_ROUTE = 'POST /api/v1/password-reset-requests';

/** 2 つの経路が共有する 202 の本文 [assumed]。 */
export const ACCEPTED_BODY = Object.freeze({ status: 'accepted' });

export interface AuthRequestRouteDeps {
  db?: pg.Pool;
  keys?: WebKeyProvider;
  rateLimiter?: RateLimiter;
  enqueue?: Enqueue;
  resetTokenSigningKey?: string;
}

/** 本文の email。形が違えば undefined（400 `validation_failed`）。 */
export function parseAuthRequestBody(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email } = body as Record<string, unknown>;
  return isEmailInput(email) ? email : undefined;
}

/** 数えに使うメールアドレス。本文に空白でない email の文字列がなければ undefined（メールアドレスの規則を数えない）。 */
function emailToCount(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email } = body as Record<string, unknown>;
  return typeof email === 'string' && email.trim() !== '' ? email : undefined;
}

type RequestFn = (deps: MailTokenRequestDeps, email: string) => Promise<MailTokenRequestResult>;

function registerRoute(app: FastifyInstance, deps: AuthRequestRouteDeps, route: string, fn: RequestFn): void {
  const path = route.slice('POST '.length);
  app.post(
    path,
    {
      onRequest: async (request, reply) => {
        if (!deps.rateLimiter) return sendInternal(reply);
        const limited = await deps.rateLimiter.hit(route, { ip: request.ip }, { subjects: ['ip'] });
        if (limited.limited) return replyRateLimited(reply);
      },
    },
    async (request, reply) => {
      const counted = emailToCount(request.body);
      if (counted !== undefined) {
        const limited = await deps.rateLimiter!.hit(route, { email: counted }, { subjects: ['email'] });
        if (limited.limited) return replyRateLimited(reply);
      }
      const email = parseAuthRequestBody(request.body);
      if (email === undefined) return sendValidationFailed(reply);
      const { db, keys, enqueue, resetTokenSigningKey } = deps;
      if (!db || !keys || !enqueue || !resetTokenSigningKey) return sendInternal(reply);
      await fn({ db, keys, clock: app.clock, enqueue, resetTokenSigningKey }, email);
      return reply.code(202).header('cache-control', 'no-store').send(ACCEPTED_BODY);
    },
  );
}

export function registerAuthRequestRoutes(app: FastifyInstance, deps: AuthRequestRouteDeps): void {
  registerRoute(app, deps, EMAIL_VERIFICATION_REQUESTS_ROUTE, requestEmailVerification);
  registerRoute(app, deps, PASSWORD_RESET_REQUESTS_ROUTE, requestPasswordReset);
}
