// POST /api/v1/sessions（ログイン、api.md §7 F-02、FR-092・YGO-095）。認証なし。ハンドラは入力を確かめてログインの関数を呼ぶだけ。
// 受け取る項目: email・password。totp_code（二要素認証、ADR-0090 の D6）はモデレーターの経路の M で足すので、まだ読まない。
// 確かめる順（YGO-095）:
//   1. onRequest のフック（本文を読む前）: 流量の制限がなければ 500（依存の欠け）。IP ごとの規則を数え、超えていれば 429。
//      JSON として読めない本文・JSON でない Content-Type の要求も数える（ADR-0088 の D2・D3、ADR-0090 の D5）。
//   2. ハンドラ: 本文に空白でない email の文字列があれば、メールアドレスごとの規則を数え、超えていれば 429。
//      email の文字列がない要求ではこの規則を数えない [assumed]（security.md §3.5。その要求ではパスワードを試せない）。
//      1. で 429 にした要求はメールアドレスごとの規則を数えない [assumed]（本文を読む前に返すため）。
//   3. 本文の形が違えば（オブジェクトでない・email か password が文字列でない・email が空白だけ）400 `validation_failed`。
//   4. DB・鍵が欠けていれば 500。
//   5. ログインの関数: 失敗はどれも同じ 401 `unauthenticated`（http/errors.ts の 1 つの定数）。
//      通れば 200 `{"status":"authenticated"}` と Set-Cookie（domain/auth/sessions.ts）。住民 ID・住所・メールアドレスは返さない [assumed]。
// 流量の制限の IP は request.ip（本番のプロキシの後ろでの扱いは gaps.md G-090）。
// 429 の規則の値の確かめ（TC-031）は YGO-125。
import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { type LoginInput, login } from '../domain/auth/login.js';
import { sessionCookie } from '../domain/auth/sessions.js';
import { sendInternal, sendUnauthenticated, sendValidationFailed } from '../http/errors.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const ROUTE = 'POST /api/v1/sessions';

export interface SessionRouteDeps {
  db?: pg.Pool;
  keys?: WebKeyProvider;
  rateLimiter?: RateLimiter;
}

/** 要求の本文を確かめる。形が違えば undefined（400 `validation_failed`）。長さはここでは見ない（401 にする）。 */
export function parseLoginBody(body: unknown): LoginInput | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email, password } = body as Record<string, unknown>;
  if (typeof email !== 'string' || email.trim() === '' || typeof password !== 'string') return undefined;
  return { email, password };
}

/** 数えに使うメールアドレス。本文に空白でない email の文字列がなければ undefined（メールアドレスの規則を数えない）。 */
function emailToCount(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { email } = body as Record<string, unknown>;
  return typeof email === 'string' && email.trim() !== '' ? email : undefined;
}

export function registerSessionRoutes(app: FastifyInstance, deps: SessionRouteDeps): void {
  app.post(
    '/api/v1/sessions',
    {
      onRequest: async (request, reply) => {
        if (!deps.rateLimiter) return sendInternal(reply);
        const limited = await deps.rateLimiter.hit(ROUTE, { ip: request.ip }, { subjects: ['ip'] });
        if (limited.limited) return replyRateLimited(reply);
      },
    },
    async (request, reply) => {
      const email = emailToCount(request.body);
      if (email !== undefined) {
        const limited = await deps.rateLimiter!.hit(ROUTE, { email }, { subjects: ['email'] });
        if (limited.limited) return replyRateLimited(reply);
      }
      const input = parseLoginBody(request.body);
      if (input === undefined) return sendValidationFailed(reply);
      const { db, keys } = deps;
      if (!db || !keys) return sendInternal(reply);
      const result = await login({ db, keys, clock: app.clock }, input);
      if (result.kind === 'unauthenticated') return sendUnauthenticated(reply);
      return reply
        .code(200)
        .header('cache-control', 'no-store')
        .header('set-cookie', sessionCookie(result.token))
        .send({ status: 'authenticated' });
    },
  );
}
