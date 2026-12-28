// Cookie だけで認証する、状態を変える要求の CSRF の検査（YGO-224、ADR-0123、security.md §3.5・T-08）。
// - `buildApp` の onRoute で、`requireSession` を onRequest に持つ状態を変える経路（GET・HEAD・OPTIONS 以外）の
//   先頭に `cookieCsrfGuard` を足す。認証なしの経路・読むだけの経路には当てない。
// - 見る要求は「`Authorization` がなく `__Host-session` の Cookie がある要求」だけ。`Authorization` がある要求は
//   ADR-0116 の D9（session-auth.ts）に任せ、Cookie もない要求は `requireSession` が 401 にする。
// - 次のどれかなら断る: `Origin` がない・`Origin` が `Host` と同じ起点でない（`null`・`http`・別のホストを含む）・
//   `X-Requested-With` がない（空白だけも同じ）。
// - 断る形は D9 と同じ 401 `unauthenticated`（SESSION_REQUIRED_BODY）。DB を引かず、流量の制限に数えず、何も変えない。
import type { FastifyReply, FastifyRequest, RouteOptions } from 'fastify';
import { hasSessionCookie, sameOriginAsHost } from '../domain/auth/sessions.js';
import { sendSessionRequired } from './errors.js';
import { isSessionHook } from './session-auth.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function isStateChangingMethod(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

/** 断る要求か（Cookie だけの要求で、Origin か独自ヘッダの条件を満たさない）。 */
export function cookieCsrfRejected(request: FastifyRequest): boolean {
  const { authorization, cookie, origin, host } = request.headers;
  if (authorization !== undefined || !hasSessionCookie(cookie)) return false;
  if (typeof origin !== 'string' || !sameOriginAsHost(origin, host)) return true;
  const requestedWith = request.headers['x-requested-with'];
  return typeof requestedWith !== 'string' || requestedWith.trim() === '';
}

export async function cookieCsrfGuard(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  if (cookieCsrfRejected(request)) return sendSessionRequired(reply);
  return undefined;
}

/** onRoute のフック。状態を変える経路で onRequest に requireSession があれば、先頭に cookieCsrfGuard を足す。 */
export function applyCookieCsrfGuard(routeOptions: RouteOptions): void {
  const methods = Array.isArray(routeOptions.method) ? routeOptions.method : [routeOptions.method];
  if (!methods.some((m) => isStateChangingMethod(m))) return;
  const current = routeOptions.onRequest;
  const hooks = current === undefined ? [] : Array.isArray(current) ? current : [current];
  if (!hooks.some((h) => isSessionHook(h))) return;
  routeOptions.onRequest = [cookieCsrfGuard, ...hooks] as RouteOptions['onRequest'];
}
