// サーバー側のセッション（YGO-095、ADR-0090、security.md §3.3、db.md §2 sessions）。
// - Cookie の値（セッションのトークン）は 32 バイトの乱数を base64url（= なし、43 文字）にしたもの [assumed]。
// - sessions.token_hash はトークンの文字列の SHA-256（32 バイト）。平文は DB・ログに置かない。
// - 期限: 操作なしで 30 日、発行から 90 日（security.md §3.3 [assumed]）。expires_at = least(created + 90 日, last_seen + 30 日)。
import { createHash, randomBytes } from 'node:crypto';

const DAY_MS = 24 * 60 * 60 * 1000;

export const SESSION_COOKIE_NAME = '__Host-session';
export const SESSION_TOKEN_BYTES = 32;
/** 操作なしで切れるまで（30 日）。 */
export const SESSION_IDLE_TTL_MS = 30 * DAY_MS;
/** 発行から切れるまで（90 日）。 */
export const SESSION_ABSOLUTE_TTL_MS = 90 * DAY_MS;
/** Cookie の Max-Age（秒）。発行から 90 日 [assumed]。操作なしの 30 日はサーバーの expires_at で切る。 */
export const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_ABSOLUTE_TTL_MS / 1000;
/** last_seen_at を書き直す間隔（1 時間、db.md §2 sessions [assumed]）。これを過ぎた要求のときだけ書く。 */
export const SESSION_LAST_SEEN_WRITE_INTERVAL_MS = 60 * 60 * 1000;
/** 再認証が有効な時間（10 分、ADR-0090 の D5 [assumed]）。reauthenticated_at からちょうど 10 分は満たさない。 */
export const REAUTHENTICATION_WINDOW_MS = 10 * 60 * 1000;

/** 新しいセッションのトークン（Cookie の値）。 */
export function newSessionToken(): string {
  return randomBytes(SESSION_TOKEN_BYTES).toString('base64url');
}

/** sessions.token_hash（SHA-256、32 バイト）。 */
export function sessionTokenHash(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

/** expires_at = min(created + 90 日, lastSeen + 30 日)。 */
export function sessionExpiresAt(created: Date, lastSeen: Date): Date {
  return new Date(
    Math.min(created.getTime() + SESSION_ABSOLUTE_TTL_MS, lastSeen.getTime() + SESSION_IDLE_TTL_MS),
  );
}

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/**
 * 要求の Cookie のヘッダから `__Host-session` の値を取り出す（YGO-098）。
 * ない・43 文字の base64url でない値は undefined（DB を引かずに 401）[assumed]。同じ名前が複数あれば最初のもの [assumed]。
 */
export function sessionTokenFromCookie(header: string | undefined): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== SESSION_COOKIE_NAME) continue;
    const value = part.slice(eq + 1).trim();
    return SESSION_TOKEN_PATTERN.test(value) ? value : undefined;
  }
  return undefined;
}

/**
 * Set-Cookie の値。`__Host-` の接頭辞なので Path=/・Secure・Domain なし（security.md §3.3）。
 * 属性の並びと Max-Age は [assumed]。
 */
export function sessionCookie(token: string): string {
  return (
    `${SESSION_COOKIE_NAME}=${token}; Path=/; Max-Age=${SESSION_COOKIE_MAX_AGE_SECONDS}; ` +
    'HttpOnly; Secure; SameSite=Lax'
  );
}

/**
 * ログアウトで Cookie を消す Set-Cookie の値（YGO-115）。値は空、Max-Age=0。ほかの属性はログインと同じ
 * （`__Host-` の Cookie は Path=/・Secure がないと上書きできない）[assumed]。
 */
export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
