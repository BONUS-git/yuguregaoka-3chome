// FR-092 パスワードの変更（YGO-124、ADR-0090 の D4・D7・ADR-0111、api.md §7 F-02、security.md §3.2・§3.3、db.md §2 sessions）。
// 経路は PUT /api/v1/me/password（routes/me.ts）。再認証と新しいパスワードの検査（checkPassword）は経路が先に済ませる。
// - ハッシュ（Argon2id、password.ts）の計算はトランザクションの前に行い、行のロックを持つ時間を短くする（password-reset.ts と同じ）[assumed]。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（ADR-0112）。
// - 1 つのトランザクションで credentials.password_hash と updated_at を書き、その住民の sessions の行のうち、
//   今のセッションのほかをすべて消す（ADR-0090 の D4・D7。invalidated_at は付けず行を消す）。今のセッションは残す。
// - 退去を受け付けた住民（residents.deleted_at あり）は何も書かずに not_found（経路は認証の 401 と同じ本文を返す）[assumed]。
// - 通知の購読を同じトランザクションで消すこと（ADR-0090 の D4）は、その表を作る M（M3）のチケットが足す（gaps.md G-095）。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { hashPassword } from './password.js';

export interface PasswordChangeDeps {
  db: pg.Pool;
  clock: Clock;
}

export interface PasswordChangeInput {
  residentId: string;
  /** 今のセッションの sessions.id。この行だけ残す。 */
  sessionId: string;
  /** checkPassword を通った新しいパスワード。 */
  password: string;
}

export type PasswordChangeResult = { kind: 'changed' } | { kind: 'not_found' };

export async function changePassword(deps: PasswordChangeDeps, input: PasswordChangeInput): Promise<PasswordChangeResult> {
  const now = deps.clock.now();
  const passwordHash = await hashPassword(input.password);
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query(
      `UPDATE credentials c SET password_hash = $2, updated_at = $3
         FROM residents r
        WHERE c.resident_id = $1 AND r.id = c.resident_id AND r.deleted_at IS NULL`,
      [input.residentId, passwordHash, now],
    );
    if (r.rowCount !== 1) {
      await client.query('ROLLBACK');
      return { kind: 'not_found' };
    }
    await client.query('DELETE FROM sessions WHERE resident_id = $1 AND id <> $2', [input.residentId, input.sessionId]);
    await client.query('COMMIT');
    return { kind: 'changed' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
