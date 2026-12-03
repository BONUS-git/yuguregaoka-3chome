// セッションの認証（YGO-098・YGO-115、api.md §4、db.md §2 sessions の「認証の確かめ」、ADR-0090）。
// - Cookie のトークンの SHA-256 で sessions を引き、invalidated_at IS NULL かつ expires_at > 今（clock.now()、ADR-0112）の行だけを通す。
// - 退去を受け付けた住民（residents.deleted_at あり）のセッションは通さない [assumed]（ログインと同じ扱い）。
// - 操作なしの 30 日の延長（YGO-115、db.md §2 sessions）: 前に last_seen_at を書いた時刻から 1 時間を過ぎた要求のときだけ、
//   1 文の条件つき UPDATE で last_seen_at = 今 と expires_at = least(created + 90 日, 今 + 30 日) を書く。
//   ちょうど 1 時間のときは書かない [assumed]。同時の要求で 2 度書かないよう、同じ条件を UPDATE の WHERE にも置く。
//   書けなかった（ほかの要求が先に書いた・その間に行が消えた）ときも、読んだ行で通す [assumed]。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { SESSION_LAST_SEEN_WRITE_INTERVAL_MS, sessionExpiresAt, sessionTokenHash } from './sessions.js';

export interface AuthenticateDeps {
  db: pg.Pool;
  clock: Clock;
}

export interface AuthenticatedSession {
  /** sessions.id。経路の中だけで使い、応答に出さない。 */
  sessionId: string;
  residentId: string;
  createdAt: Date;
  lastSeenAt: Date;
  reauthenticatedAt: Date;
}

interface SessionRow {
  id: string;
  resident_id: string;
  created_at: Date;
  last_seen_at: Date;
  reauthenticated_at: Date;
}

export async function authenticateSession(
  deps: AuthenticateDeps,
  token: string,
): Promise<AuthenticatedSession | undefined> {
  const now = deps.clock.now();
  const r = await deps.db.query<SessionRow>(
    `SELECT s.id, s.resident_id, s.created_at, s.last_seen_at, s.reauthenticated_at
       FROM sessions s JOIN residents r ON r.id = s.resident_id
      WHERE s.token_hash = $1 AND s.invalidated_at IS NULL AND s.expires_at > $2 AND r.deleted_at IS NULL`,
    [sessionTokenHash(token), now],
  );
  const row = r.rows[0];
  if (!row) return undefined;
  let lastSeenAt = row.last_seen_at;
  const threshold = new Date(now.getTime() - SESSION_LAST_SEEN_WRITE_INTERVAL_MS);
  if (lastSeenAt.getTime() < threshold.getTime()) {
    const u = await deps.db.query(
      `UPDATE sessions SET last_seen_at = $2, expires_at = $3
        WHERE id = $1 AND last_seen_at < $4`,
      [row.id, now, sessionExpiresAt(row.created_at, now), threshold],
    );
    if (u.rowCount === 1) lastSeenAt = now;
  }
  return {
    sessionId: row.id,
    residentId: row.resident_id,
    createdAt: row.created_at,
    lastSeenAt,
    reauthenticatedAt: row.reauthenticated_at,
  };
}
