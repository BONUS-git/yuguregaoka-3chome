// セッションの認証（YGO-098、api.md §4、db.md §2 sessions の「認証の確かめ」、ADR-0090）。
// - Cookie のトークンの SHA-256 で sessions を引き、invalidated_at IS NULL かつ expires_at > 今（clock.now()、ADR-0112）の行だけを通す。
// - 退去を受け付けた住民（residents.deleted_at あり）のセッションは通さない [assumed]（ログインと同じ扱い）。
// - last_seen_at と expires_at の更新（操作なしの 30 日の延長）は YGO-115 が足す。ここでは読むだけ。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { sessionTokenHash } from './sessions.js';

export interface AuthenticateDeps {
  db: pg.Pool;
  clock: Clock;
}

export interface AuthenticatedSession {
  residentId: string;
}

export async function authenticateSession(
  deps: AuthenticateDeps,
  token: string,
): Promise<AuthenticatedSession | undefined> {
  const r = await deps.db.query<{ resident_id: string }>(
    `SELECT s.resident_id
       FROM sessions s JOIN residents r ON r.id = s.resident_id
      WHERE s.token_hash = $1 AND s.invalidated_at IS NULL AND s.expires_at > $2 AND r.deleted_at IS NULL`,
    [sessionTokenHash(token), deps.clock.now()],
  );
  const row = r.rows[0];
  return row ? { residentId: row.resident_id } : undefined;
}
