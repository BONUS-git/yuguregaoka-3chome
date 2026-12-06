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
//
// POST /api/v1/session-tokens（トークンの発行、FR-130・YGO-157、ADR-0116 の D8・D11）。認証なし。
//   確かめる順・本文・失敗の応答・数える規則はログインと同じ（同じ規則のオブジェクトなので、同じ窓で合わせて数える）。
//   通れば 200・`Cache-Control: no-store`・`{"token":"<値>"}`。Set-Cookie は返さない。要求の Cookie は読まない [assumed]。
//   トークンでの認証は http/session-auth.ts（D9）。トークンの要求のログアウトと今のセッションの取り消しは Set-Cookie を返さない（D10）。
//
// POST /api/v1/sessions/current/reauthentication（再認証、FR-098・YGO-115、ADR-0090 の D5、security.md §3.4）。
// 確かめる順:
//   1. onRequest（本文を読む前）: 認証（401 `unauthenticated`）→ 再認証の流量の制限（住民ごと 10 回／15 分、429）。
//      本文の形が違う要求・読めない本文の要求も数える（成功も失敗も数える）。
//   2. 本文の形（オブジェクトでない・password が文字列でない、400 `validation_failed`）。ほかのキーは見ない [assumed]。
//   3. パスワードの照合: 違えば 401 `reauthentication_failed` でセッションは残す。正しければ reauthenticated_at を書いて 204。
// DELETE /api/v1/sessions/current（ログアウト、FR-098・YGO-115、ADR-0090 の D4）。
//   1. onRequest: 認証（401）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行、429）。どちらでも行は消さない。
//   2. 今のセッションの行を消し、204・`Cache-Control: no-store`・Cookie を消す Set-Cookie（Max-Age=0）。
//
// GET /api/v1/sessions（セッションの一覧、FR-100・YGO-116、ADR-0090 の D3、domain/auth/session-list.ts）。
//   1. onRequest: 認証（401 `unauthenticated`）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行、429）。
//   2. 200・`Cache-Control: no-store`・`{"sessions":[{"id","created_at","last_seen_at","current"}]}`。
//      時刻は UTC の ISO 8601 [assumed]。件数は返さない。並びは新しい順 [assumed]。
// DELETE /api/v1/sessions/{id}（セッションの取り消し、FR-100・YGO-116、ADR-0090 の D3・D4）。再認証は求めない。
//   1. onRequest: 認証（401）→ 既定の流量の制限（429）。どちらでも行は消さない。
//   2. id の形（ハイフンつきの UUID でなければ DB を引かずに 404 `not_found`）。
//   3. その住民の有効なセッションの行を消す。消せなければ（ほかの住民・存在しない・期限切れ）同じ本文の 404。
//   4. 204・`Cache-Control: no-store`。消したのが今のセッションならログアウトと同じく Cookie を消す Set-Cookie も返す。
//   静的な `/api/v1/sessions/current` は Fastify が引数つきの経路より先に当てるので、ログアウトはこの経路に来ない。
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type pg from 'pg';
import type { WebKeyProvider } from '../adapters/keys/index.js';
import { type LoginInput, login } from '../domain/auth/login.js';
import { logout } from '../domain/auth/logout.js';
import { listSessions, normalizeSessionId, revokeSession } from '../domain/auth/session-list.js';
import { reauthenticate } from '../domain/auth/reauthenticate.js';
import { clearedSessionCookie, sessionCookie } from '../domain/auth/sessions.js';
import {
  sendInternal,
  sendNotFound,
  sendReauthenticationFailed,
  sendUnauthenticated,
  sendValidationFailed,
} from '../http/errors.js';
import { requireSession } from '../http/session-auth.js';
import { type RateLimiter, replyRateLimited } from '../rate-limit/limiter.js';

const ROUTE = 'POST /api/v1/sessions';
export const TOKEN_ROUTE = 'POST /api/v1/session-tokens';
export const REAUTHENTICATION_ROUTE = 'POST /api/v1/sessions/current/reauthentication';

/** 認証のあとに置く流量の制限の onRequest（住民ごと）。route は rules.ts の経路のキー。 */
export function residentRateLimit(deps: { rateLimiter?: RateLimiter }, route: string) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<FastifyReply | undefined> => {
    if (!deps.rateLimiter) return sendInternal(reply);
    const limited = await deps.rateLimiter.hit(route, { residentId: request.residentId! });
    if (limited.limited) return replyRateLimited(reply);
    return undefined;
  };
}

/** 再認証の本文を確かめる。形が違えば undefined（400 `validation_failed`）。 */
export function parseReauthenticationBody(body: unknown): { password: string } | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const { password } = body as Record<string, unknown>;
  return typeof password === 'string' ? { password } : undefined;
}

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

/**
 * ログインとトークンの発行に共通の経路（YGO-095・YGO-157、ADR-0116 の D8）。数え方・本文・失敗の応答は同じで、
 * 通ったときの応答だけを respond で分ける。route は rules.ts の経路のキー（どちらも同じ規則のオブジェクトなので合わせて数える）。
 */
function registerLoginLikeRoute(
  app: FastifyInstance,
  deps: SessionRouteDeps,
  path: string,
  route: string,
  respond: (reply: FastifyReply, token: string) => FastifyReply,
): void {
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
      const email = emailToCount(request.body);
      if (email !== undefined) {
        const limited = await deps.rateLimiter!.hit(route, { email }, { subjects: ['email'] });
        if (limited.limited) return replyRateLimited(reply);
      }
      const input = parseLoginBody(request.body);
      if (input === undefined) return sendValidationFailed(reply);
      const { db, keys } = deps;
      if (!db || !keys) return sendInternal(reply);
      const result = await login({ db, keys, clock: app.clock }, input);
      if (result.kind === 'unauthenticated') return sendUnauthenticated(reply);
      return respond(reply.code(200).header('cache-control', 'no-store'), result.token);
    },
  );
}

export function registerSessionRoutes(app: FastifyInstance, deps: SessionRouteDeps): void {
  registerLoginLikeRoute(app, deps, '/api/v1/sessions', ROUTE, (reply, token) =>
    reply.header('set-cookie', sessionCookie(token)).send({ status: 'authenticated' }),
  );

  // トークンの発行（ADR-0116 の D8）。Set-Cookie は返さず、値は本文でだけ返す。要求の Cookie は読まない。
  registerLoginLikeRoute(app, deps, '/api/v1/session-tokens', TOKEN_ROUTE, (reply, token) => reply.send({ token }));

  app.post(
    '/api/v1/sessions/current/reauthentication',
    { onRequest: [requireSession(deps), residentRateLimit(deps, REAUTHENTICATION_ROUTE)] },
    async (request, reply) => {
      const input = parseReauthenticationBody(request.body);
      if (input === undefined) return sendValidationFailed(reply);
      // onRequest が db・residentId・sessionId を確かめてある。
      const result = await reauthenticate(
        { db: deps.db!, clock: app.clock },
        { sessionId: request.sessionId!, residentId: request.residentId!, password: input.password },
      );
      if (result.kind === 'failed') return sendReauthenticationFailed(reply);
      return reply.code(204).header('cache-control', 'no-store').send();
    },
  );

  app.delete(
    '/api/v1/sessions/current',
    { onRequest: [requireSession(deps), residentRateLimit(deps, 'default')] },
    async (request, reply) => {
      await logout(deps.db!, request.sessionId!, request.residentId!);
      reply.code(204).header('cache-control', 'no-store');
      // トークンの要求には Set-Cookie を返さない（ADR-0116 の D10）。
      if (request.authKind === 'cookie') reply.header('set-cookie', clearedSessionCookie());
      return reply.send();
    },
  );

  app.get(
    '/api/v1/sessions',
    { onRequest: [requireSession(deps), residentRateLimit(deps, 'default')] },
    async (request, reply) => {
      const sessions = await listSessions({ db: deps.db!, clock: app.clock }, request.residentId!, request.sessionId!);
      return reply.code(200).header('cache-control', 'no-store').send({ sessions });
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/v1/sessions/:id',
    { onRequest: [requireSession(deps), residentRateLimit(deps, 'default')] },
    async (request, reply) => {
      const id = normalizeSessionId(request.params.id);
      if (id === undefined) return sendNotFound(reply);
      const revoked = await revokeSession({ db: deps.db!, clock: app.clock }, request.residentId!, id);
      if (!revoked) return sendNotFound(reply);
      reply.code(204).header('cache-control', 'no-store');
      if (id === request.sessionId && request.authKind === 'cookie') reply.header('set-cookie', clearedSessionCookie());
      return reply.send();
    },
  );
}
