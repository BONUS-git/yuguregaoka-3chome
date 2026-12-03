// POST /api/v1/password-resets（パスワードの再設定の完了、api.md §7 F-02、FR-092・YGO-121、ADR-0080 の D7・ADR-0090 の D4）。
// 認証なし。ハンドラは入力を確かめて完了の関数（domain/auth/password-reset.ts）を呼ぶだけ。
// 確かめる順（routes/email-verifications.ts に合わせる）[assumed]:
//   1. onRequest のフック（本文を読む前）: 流量の制限がなければ 500（依存の欠け）。IP ごとの規則（20 回／1 時間）を数え、
//      超えていれば 429。JSON として読めない本文・JSON でない Content-Type の要求も数える（ADR-0088 の D3、security.md §3.5）。
//   2. 本文は `{"token": "<リンクのトークン>", "password": "<新しいパスワード>"}` [assumed]。オブジェクトでない・
//      token か password が文字列でなければ 400 `validation_failed`。ほかのキーは見ない [assumed]。
//   3. 新しいパスワードが checkPassword（security.md §3.2）に合わなければ 400 `validation_failed`。
//      トークンより先に確かめるので、規則に合わない値ではトークンを使い切らない。
//   4. token が空か 256 文字を超えるなら、DB を引かずに 400 `token_invalid`（上限は確認の完了と同じ）。
//   5. DB・トークンの署名鍵が欠けていれば 500。
//   6. 完了の関数: 通れば 204（`Cache-Control: no-store`、本文と Set-Cookie なし）。違う・切れた・使ったトークンは
//      どれも同じ 400 `token_invalid`。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。規則の値の網羅的な確かめ（TC-031）は YGO-125。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { completePasswordReset } from '../domain/auth/password-reset.js';
import { checkPassword } from '../domain/auth/password-policy.js';
import { sendInternal, sendTokenInvalid, sendValidationFailed } from '../http/errors.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';
import { VERIFICATION_TOKEN_MAX_LENGTH } from './email-verifications.js';

export const PASSWORD_RESETS_ROUTE = 'POST /api/v1/password-resets';

export interface PasswordResetRouteDeps {
  db?: pg.Pool;
  rateLimiter?: RateLimiter;
  resetTokenSigningKey?: string;
}

/** 本文の token と password。形が違えば undefined（400 `validation_failed`）。値の中身はここでは見ない。 */
export function parsePasswordResetBody(body: unknown): { token: string; password: string } | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { token, password } = body as Record<string, unknown>;
  if (typeof token !== 'string' || typeof password !== 'string') return undefined;
  return { token, password };
}

export function registerPasswordResetRoutes(app: FastifyInstance, deps: PasswordResetRouteDeps): void {
  app.post(
    '/api/v1/password-resets',
    {
      onRequest: async (request, reply) => {
        if (!deps.rateLimiter) return sendInternal(reply);
        const limited = await deps.rateLimiter.hit(PASSWORD_RESETS_ROUTE, { ip: request.ip });
        if (limited.limited) return replyRateLimited(reply);
      },
    },
    async (request, reply) => {
      const input = parsePasswordResetBody(request.body);
      if (input === undefined) return sendValidationFailed(reply);
      if (!checkPassword(input.password).ok) return sendValidationFailed(reply);
      if (input.token === '' || input.token.length > VERIFICATION_TOKEN_MAX_LENGTH) return sendTokenInvalid(reply);
      const { db, resetTokenSigningKey } = deps;
      if (!db || !resetTokenSigningKey) return sendInternal(reply);
      const result = await completePasswordReset({ db, clock: app.clock, resetTokenSigningKey }, input);
      if (result.kind === 'token_invalid') return sendTokenInvalid(reply);
      return reply.code(204).header('cache-control', 'no-store').send();
    },
  );
}
