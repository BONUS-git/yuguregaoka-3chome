// 再認証（YGO-115、FR-098、ADR-0090 の D5、security.md §3.4）。
// - 今のセッションの住民のパスワードを照合する。正しければ、そのセッションの reauthenticated_at を clock.now() にする。
// - 違えば failed。セッションは残す（ログアウトさせない）。
// - 長すぎるパスワードはハッシュを計算せずに failed（ログインと同じ上限）[assumed]。
// - 流量の制限は経路（routes/sessions.ts）が先に確かめる。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { LOGIN_PASSWORD_MAX_LENGTH } from './login.js';
import { verifyPassword } from './password.js';

export interface ReauthenticateDeps {
  db: pg.Pool;
  clock: Clock;
}

export interface ReauthenticateInput {
  sessionId: string;
  residentId: string;
  password: string;
}

export type ReauthenticateResult = { kind: 'ok' } | { kind: 'failed' };

export async function reauthenticate(deps: ReauthenticateDeps, input: ReauthenticateInput): Promise<ReauthenticateResult> {
  if ([...input.password].length > LOGIN_PASSWORD_MAX_LENGTH) return { kind: 'failed' };
  const r = await deps.db.query<{ password_hash: string }>(
    'SELECT password_hash FROM credentials WHERE resident_id = $1',
    [input.residentId],
  );
  const row = r.rows[0];
  if (!row) return { kind: 'failed' };
  if (!(await verifyPassword(input.password, row.password_hash))) return { kind: 'failed' };
  // 照合のあいだに行が消えた・無効になったときは書かない（次の要求が 401 になる）[assumed]。
  await deps.db.query(
    `UPDATE sessions SET reauthenticated_at = $3
      WHERE id = $1 AND resident_id = $2 AND invalidated_at IS NULL`,
    [input.sessionId, input.residentId, deps.clock.now()],
  );
  return { kind: 'ok' };
}
