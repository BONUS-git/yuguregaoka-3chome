// FR-092 パスワードの再設定の完了（YGO-121、ADR-0080 の D2・D7・ADR-0090 の D4・ADR-0111、api.md §7 F-02、
// db.md §2 auth_tokens・sessions、security.md §3.2・§3.3）。
// - リンクのトークンの鍵付きハッシュ（tokens.ts の tokenHash、RESET_TOKEN_SIGNING_KEY）で、purpose = password_reset の
//   auth_tokens を引く。退去を受け付けた住民（residents.deleted_at あり）のトークンは引かない（token_invalid）[assumed]。
// - 違う・期限が切れた・使ったトークンはどれも token_invalid（経路は 1 つの定数の本文で 400 を返す）。
//   期限は expires_at > now のときだけ通す（ちょうど 30 分は切れている。verify-email.ts とそろえる）。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
// - 新しいパスワードの検査（checkPassword）は経路が先に済ませる。ハッシュの計算はトランザクションの前に行い、
//   行のロックを持つ時間を短くする [assumed]（トークンが違っても計算はするが、経路の流量の制限で回数が限られる）。
// - auth_tokens と credentials の行を FOR UPDATE でロックしてから確かめるので、同じトークンが同時に来ても通るのは片方だけ。
// - 通れば 1 つのトランザクションで auth_tokens.used_at・credentials.password_hash と updated_at を書き、
//   その住民の sessions の行をすべて消す（ADR-0090 の D4。invalidated_at は付けず行を消す）。
//   通知の購読と送った記録を同じトランザクションで消すこと（ADR-0081 の D4・ADR-0090 の D4）は、
//   その表を作る M（M3）のチケットが足す（gaps.md G-095）。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { hashPassword } from './password.js';
import { tokenHash } from './tokens.js';

export interface PasswordResetDeps {
  db: pg.Pool;
  clock: Clock;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。 */
  resetTokenSigningKey: string;
}

export interface PasswordResetInput {
  token: string;
  /** checkPassword を通った新しいパスワード。 */
  password: string;
}

export type PasswordResetResult = { kind: 'reset' } | { kind: 'token_invalid' };

interface TokenRow {
  id: string;
  resident_id: string;
  used_at: Date | null;
  expires_at: Date;
}

export async function completePasswordReset(
  deps: PasswordResetDeps,
  input: PasswordResetInput,
): Promise<PasswordResetResult> {
  const now = deps.clock.now();
  const hash = tokenHash(input.token, deps.resetTokenSigningKey);
  const passwordHash = await hashPassword(input.password);
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query<TokenRow>(
      `SELECT t.id, t.resident_id, t.used_at, t.expires_at
         FROM auth_tokens t
         JOIN credentials c ON c.resident_id = t.resident_id
         JOIN residents r ON r.id = t.resident_id
        WHERE t.token_hash = $1 AND t.purpose = 'password_reset' AND r.deleted_at IS NULL
        FOR UPDATE OF t, c`,
      [hash],
    );
    const row = r.rows[0];
    if (!row || row.used_at !== null || row.expires_at.getTime() <= now.getTime()) {
      await client.query('ROLLBACK');
      return { kind: 'token_invalid' };
    }
    await client.query('UPDATE auth_tokens SET used_at = $2 WHERE id = $1', [row.id, now]);
    await client.query('UPDATE credentials SET password_hash = $2, updated_at = $3 WHERE resident_id = $1', [
      row.resident_id,
      passwordHash,
      now,
    ]);
    await client.query('DELETE FROM sessions WHERE resident_id = $1', [row.resident_id]);
    await client.query('COMMIT');
    return { kind: 'reset' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
