// サーバー側のセッション（YGO-095、ADR-0090、security.md §3.3、db.md §2 sessions）。
// - Cookie の値（セッションのトークン）は 32 バイトの乱数を base64url（= なし、43 文字）にしたもの [assumed]。
// - sessions.token_hash はトークンの文字列の SHA-256（32 バイト）。平文は DB・ログに置かない。
// - 期限: 操作なしで 30 日、発行から 90 日（security.md §3.3 [assumed]）。expires_at = least(created + 90 日, last_seen + 30 日)。
// - 認証の確かめ・再認証・ログアウト（YGO-115、FR-098、ADR-0090 の D1・D4・D5）。時刻はどれも clock.now() を 1 回だけ読み、
//   SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
import { createHash, randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { verifyPassword } from './password.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

/** last_seen_at を書き直す間隔（1 時間）。前の書き込みからちょうど 1 時間では書かない [assumed]。 */
export const SESSION_LAST_SEEN_INTERVAL_MS = 60 * MINUTE_MS;
/** 再認証が効く長さ（10 分、ADR-0090 の D5）。ちょうど 10 分はまだ効く（ADR-0112 の D3）。 */
export const REAUTH_WINDOW_MS = 10 * MINUTE_MS;
/** Cookie の値の形（32 バイトの base64url、= なし）。これに合わない値は DB を引かずに 401。 */
export const SESSION_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
/** 再認証のパスワードの上限（ログインの LOGIN_PASSWORD_MAX_LENGTH と同じ 1024 字）。超えればハッシュせずに失敗 [assumed]。 */
export const REAUTH_PASSWORD_MAX_LENGTH = 1024;

export const SESSION_COOKIE_NAME = '__Host-session';
export const SESSION_TOKEN_BYTES = 32;
/** 操作なしで切れるまで（30 日）。 */
export const SESSION_IDLE_TTL_MS = 30 * DAY_MS;
/** 発行から切れるまで（90 日）。 */
export const SESSION_ABSOLUTE_TTL_MS = 90 * DAY_MS;
/** Cookie の Max-Age（秒）。発行から 90 日 [assumed]。操作なしの 30 日はサーバーの expires_at で切る。 */
export const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_ABSOLUTE_TTL_MS / 1000;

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
 * Cookie ヘッダから `__Host-session` の値を取り出す（依存を足さず、ここで解釈する）。
 * ない・同じ名前が 2 つ以上ある・値が形の外なら undefined（どれも 401）[assumed]。
 */
export function readSessionToken(cookieHeader: string | string[] | undefined): string | undefined {
  if (cookieHeader === undefined) return undefined;
  const header = Array.isArray(cookieHeader) ? cookieHeader.join('; ') : cookieHeader;
  const values: string[] = [];
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === SESSION_COOKIE_NAME) values.push(part.slice(eq + 1).trim());
  }
  if (values.length !== 1) return undefined;
  const token = values[0]!;
  return SESSION_TOKEN_RE.test(token) ? token : undefined;
}

/** ログアウトで Cookie を消す Set-Cookie の値（属性はログインの Cookie にそろえる）[assumed]。 */
export function clearedSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}

/** 認証を通った今のセッション。Cookie の値と token_hash は持たない。 */
export interface AuthSession {
  id: string;
  residentId: string;
  createdAt: Date;
  lastSeenAt: Date;
  expiresAt: Date;
  reauthenticatedAt: Date;
}

export interface SessionDeps {
  db: pg.Pool;
  clock: Clock;
}

interface SessionRow {
  id: string;
  resident_id: string;
  created_at: Date;
  last_seen_at: Date;
  expires_at: Date;
  reauthenticated_at: Date;
}

function toAuthSession(row: SessionRow): AuthSession {
  return {
    id: row.id,
    residentId: row.resident_id,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
    reauthenticatedAt: row.reauthenticated_at,
  };
}

const SESSION_COLUMNS = 'id, resident_id, created_at, last_seen_at, expires_at, reauthenticated_at';

/**
 * Cookie の値から今のセッションを引く（ADR-0090 の D1）。行があり・invalidated_at IS NULL・expires_at >= now のときだけ通す
 * （ちょうど expires_at の時刻はまだ有効。境目は「過ぎた」で比べる、ADR-0112 の D3）。
 * last_seen_at は前の書き込みから 1 時間を超えたときだけ書き、同じ UPDATE で expires_at を式で書き直す。
 * 書かないあいだの操作は、操作なしの 30 日を最大 1 時間だけ早く切らせる（短くなる側にずれる）[assumed]。
 */
export async function authenticateSession(deps: SessionDeps, token: string): Promise<AuthSession | undefined> {
  if (!SESSION_TOKEN_RE.test(token)) return undefined;
  const now = deps.clock.now();
  const r = await deps.db.query<SessionRow>(
    `SELECT ${SESSION_COLUMNS} FROM sessions
      WHERE token_hash = $1 AND invalidated_at IS NULL AND expires_at >= $2`,
    [sessionTokenHash(token), now],
  );
  const row = r.rows[0];
  if (!row) return undefined;
  const threshold = new Date(now.getTime() - SESSION_LAST_SEEN_INTERVAL_MS);
  if (row.last_seen_at.getTime() < threshold.getTime()) {
    const u = await deps.db.query<SessionRow>(
      `UPDATE sessions SET last_seen_at = $2, expires_at = $3
        WHERE id = $1 AND invalidated_at IS NULL AND expires_at >= $2 AND last_seen_at < $4
        RETURNING ${SESSION_COLUMNS}`,
      [row.id, now, sessionExpiresAt(row.created_at, now), threshold],
    );
    // 同時の要求が先に書いたときは、読んだ行のまま通す。
    if (u.rows[0]) return toAuthSession(u.rows[0]);
  }
  return toAuthSession(row);
}

/**
 * 直近 10 分以内に再認証しているか（reauthenticated_at >= now − 10 分、ADR-0090 の D5）。
 * ちょうど 10 分はまだ通す（境目は「過ぎた」で比べる、ADR-0112 の D3）。
 */
export function isReauthenticated(session: AuthSession, now: Date): boolean {
  return session.reauthenticatedAt.getTime() >= now.getTime() - REAUTH_WINDOW_MS;
}

export type ReauthenticateResult = { kind: 'ok' } | { kind: 'failed' };

/**
 * パスワードで再認証する（ADR-0090 の D5）。合えば reauthenticated_at = now を書く。違えば何も書かない（セッションは残す）。
 * 1024 字を超えるパスワードはハッシュせずに失敗にする [assumed]。
 */
export async function reauthenticate(
  deps: SessionDeps,
  session: AuthSession,
  password: string,
): Promise<ReauthenticateResult> {
  if ([...password].length > REAUTH_PASSWORD_MAX_LENGTH) return { kind: 'failed' };
  const now = deps.clock.now();
  const r = await deps.db.query<{ password_hash: string }>(
    'SELECT password_hash FROM credentials WHERE resident_id = $1',
    [session.residentId],
  );
  const row = r.rows[0];
  if (!row || !(await verifyPassword(password, row.password_hash))) return { kind: 'failed' };
  const u = await deps.db.query('UPDATE sessions SET reauthenticated_at = $2 WHERE id = $1 AND invalidated_at IS NULL', [
    session.id,
    now,
  ]);
  return u.rowCount === 1 ? { kind: 'ok' } : { kind: 'failed' };
}

/**
 * セッションの行を消す（ログアウト、ADR-0090 の D4）。1 つのトランザクションの中で消す。
 * そのセッションの push_subscriptions・delivery_notifications の削除は、その表を作るチケットがここに足す（gaps.md G-093）。
 */
export async function deleteSession(db: pg.Pool, id: string): Promise<void> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM sessions WHERE id = $1', [id]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
