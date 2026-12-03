// セッションのテストの補助（YGO-115）。再認証・ログアウトの要求、sessions の行を DB から直に読むこと、
// 再認証の確かめを置いたテストだけの経路。値はどれも偽物（example.com・文書用の IP・偽の鍵の接頭辞）。
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import type pg from 'pg';
import { sessionTokenHash } from '../../src/domain/auth/sessions.js';
import { requireReauthentication, requireSession } from '../../src/http/session-auth.js';
import type { RateLimiter } from '../../src/rate-limit/limiter.js';
import { residentRateLimit } from '../../src/routes/sessions.js';
import { type TestApp, newTestIp } from './app.js';

/** テストだけの経路のパス。本物のアプリにはない。 */
export const REAUTH_PROBE_PATH = '/test-only/reauth-probe';

/**
 * 再認証の要る経路の形をまねたテストだけの経路を足す（本物の経路 `PUT /api/v1/me/email`・`PUT /api/v1/me/password` の
 * 守りは TC-084 が確かめる）。
 * 順は ADR-0090 の D5 のとおり: 認証 → 流量の制限（`PUT /api/v1/me/email` の規則、住民ごと 3 回／1 時間）→ 再認証 → 処理。
 * 処理まで届いた回数を hits に数える（「何も変えない」を確かめる）。
 */
export function reauthProbe(): {
  hits: { count: number };
  extraRoutes: (app: FastifyInstance, deps: { db: pg.Pool; rateLimiter: RateLimiter }) => void;
} {
  const hits = { count: 0 };
  return {
    hits,
    extraRoutes: (app, deps) => {
      app.put(
        REAUTH_PROBE_PATH,
        {
          onRequest: [requireSession(deps), residentRateLimit(deps, 'PUT /api/v1/me/email')],
          preHandler: requireReauthentication(),
        },
        async (_request, reply) => {
          hits.count += 1;
          return reply.code(204).send();
        },
      );
    },
  };
}

function cookieHeaders(cookie?: string): Record<string, string> {
  return cookie === undefined ? {} : { cookie };
}

/** テストだけの経路を呼ぶ。cookie を省くと Cookie のヘッダなし。 */
export function putProbe(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'PUT',
    url: REAUTH_PROBE_PATH,
    payload: { email: 'new-address@example.com' },
    headers: cookieHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/**
 * POST /api/v1/sessions/current/reauthentication。payload が文字列ならそのまま送る（Content-Type は application/json）。
 * cookie を省くと Cookie のヘッダなし。
 */
export function postReauthentication(t: TestApp, payload: unknown, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'POST',
    url: '/api/v1/sessions/current/reauthentication',
    payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
    headers: { 'content-type': 'application/json', ...cookieHeaders(cookie) },
    remoteAddress: newTestIp(),
  });
}

/** DELETE /api/v1/sessions/current。cookie を省くと Cookie のヘッダなし。 */
export function deleteCurrentSession(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'DELETE',
    url: '/api/v1/sessions/current',
    headers: cookieHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/** GET /api/v1/sessions（YGO-116）。cookie を省くと Cookie のヘッダなし。 */
export function getSessions(t: TestApp, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'GET',
    url: '/api/v1/sessions',
    headers: cookieHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

/** DELETE /api/v1/sessions/{id}（YGO-116）。id は URL の符号化をして送る。cookie を省くと Cookie のヘッダなし。 */
export function deleteSession(t: TestApp, id: string, cookie?: string): Promise<LightMyRequestResponse> {
  return t.app.inject({
    method: 'DELETE',
    url: `/api/v1/sessions/${encodeURIComponent(id)}`,
    headers: cookieHeaders(cookie),
    remoteAddress: newTestIp(),
  });
}

export interface SessionRow {
  id: string;
  resident_id: string;
  token_hash: Buffer;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  reauthenticated_at: Date;
  invalidated_at: Date | null;
}

/** 要求の Cookie のヘッダの形（`__Host-session=<値>`）から、トークンの値を取り出す。 */
export function tokenOf(cookie: string): string {
  return cookie.slice(cookie.indexOf('=') + 1);
}

/** Cookie のトークンに当たる sessions の行を DB から直に読む。なければ undefined。 */
export async function sessionRowOf(db: pg.Pool, cookie: string): Promise<SessionRow | undefined> {
  const r = await db.query<SessionRow>(
    `SELECT id, resident_id, token_hash, created_at, last_seen_at, expires_at, reauthenticated_at, invalidated_at
       FROM sessions WHERE token_hash = $1`,
    [sessionTokenHash(tokenOf(cookie))],
  );
  return r.rows[0];
}

/** その住民の sessions の行の数。 */
export async function sessionCountOf(db: pg.Pool, residentId: string): Promise<number> {
  const r = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM sessions WHERE resident_id = $1', [residentId]);
  return r.rows[0]!.n;
}
