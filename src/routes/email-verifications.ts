// POST /api/v1/email-verifications（メールの確認の完了、api.md §7、FR-091・YGO-097）。認証なし。
// ハンドラは入力を確かめて確認の関数（domain/auth/verify-email.ts）を呼ぶだけ。
// 確かめる順（routes/registrations.ts に合わせる）:
//   1. onRequest のフック（本文を読む前）: 流量の制限がなければ 500（依存の欠け）。IP ごとの規則を数え、超えていれば 429。
//      JSON として読めない本文・JSON でない Content-Type の要求も数える（ADR-0088 の D3）。
//   2. 本文は `{"token": "<リンクのトークン>"}` [assumed]。オブジェクトでない・token が文字列でなければ 400 `validation_failed`。
//   3. token が空か 256 文字を超えるなら、DB を引かずに 400 `token_invalid`（上限は [assumed]）。
//   4. DB・鍵・積む口・トークンの署名鍵が欠けていれば 500。
//   5. 確認の関数: 通れば 204（本文と Set-Cookie なし）。違う・切れた・使ったトークンはどれも同じ 400 `token_invalid`。
//      メールアドレスの変更の確認（email_change のトークン、YGO-124）も同じ経路で、通れば同じトランザクションで
//      前のアドレスを old_email_* に書き、J18 `email_change_notice` を積む（domain/auth/verify-email.ts）。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。
// 429 の規則の値の確かめ（TC-031）は YGO-125。
// 確認のメールの送り直し（POST /api/v1/email-verification-requests）は routes/auth-requests.ts。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { verifyEmail } from '../domain/auth/verify-email.js';
import { sendInternal, sendTokenInvalid, sendValidationFailed } from '../http/errors.js';
import type { Enqueue } from '../jobs/enqueue.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const ROUTE = 'POST /api/v1/email-verifications';

/** トークンの長さの上限（発行するトークンは 43 文字）[assumed]。 */
export const VERIFICATION_TOKEN_MAX_LENGTH = 256;

export interface EmailVerificationRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
  resetTokenSigningKey?: string;
  keys?: WebKeyProvider;
  enqueue?: Enqueue;
}

/** 本文の token。形が違えば undefined（400 `validation_failed`）。長さはここでは見ない（400 `token_invalid`）。 */
export function parseEmailVerificationBody(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { token } = body as Record<string, unknown>;
  return typeof token === 'string' ? token : undefined;
}

export function registerEmailVerificationRoutes(app: FastifyInstance, deps: EmailVerificationRouteDeps): void {
  app.post(
    '/api/v1/email-verifications',
    {
      onRequest: async (request, reply) => {
        if (!deps.rateLimiter) return sendInternal(reply);
        const limited = await deps.rateLimiter.hit(ROUTE, { ip: request.ip });
        if (limited.limited) return replyRateLimited(reply);
      },
    },
    async (request, reply) => {
      const token = parseEmailVerificationBody(request.body);
      if (token === undefined) return sendValidationFailed(reply);
      if (token === '' || token.length > VERIFICATION_TOKEN_MAX_LENGTH) return sendTokenInvalid(reply);
      const { db, resetTokenSigningKey, keys, enqueue } = deps;
      if (!db || !resetTokenSigningKey || !keys || !enqueue) return sendInternal(reply);
      const result = await verifyEmail({ db, clock: app.clock, resetTokenSigningKey, keys, enqueue }, token);
      if (result.kind === 'token_invalid') return sendTokenInvalid(reply);
      return reply.code(204).header('cache-control', 'no-store').send();
    },
  );
}
