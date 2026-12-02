// FR-091 メールの確認の完了（YGO-097、ADR-0080 の D6・ADR-0087・ADR-0102 の D6・D7、api.md §7、db.md §2 auth_tokens）。
// - リンクのトークンの鍵付きハッシュ（tokens.ts の tokenHash、RESET_TOKEN_SIGNING_KEY）で auth_tokens を引く。
// - 1 つのトランザクションで auth_tokens.used_at と credentials.email_verified_at を書く。
// - 違う・期限が切れた・使ったトークンはどれも token_invalid（経路は 1 つの定数の本文で 400 を返す）。
//   期限は expires_at > now のときだけ通す（ちょうど 24 時間は切れている。J18 の「ちょうど 24 時間は送らない」とそろう）。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
// - auth_tokens と credentials の行を FOR UPDATE でロックしてから確かめるので、同じトークンが同時に来ても
//   通るのは片方だけで、期限切れの登録の削除（registrations/expired.ts）と同時に動いても確認の済んだ登録は消えない。
// - 退去を受け付けた住民（residents.deleted_at あり）のトークンは引かない（token_invalid）[assumed]。
// - すでに確認済みの credentials は、最初の email_verified_at を残す [assumed]。
// - email_change のトークン（メールアドレスの変更の確認）は YGO-124 の範囲。それまでは purpose を
//   email_verification だけで引くので、email_change のトークンも token_invalid になる [assumed]。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { tokenHash } from './tokens.js';

export interface VerifyEmailDeps {
  db: pg.Pool;
  clock: Clock;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。 */
  resetTokenSigningKey: string;
}

export type VerifyEmailResult = { kind: 'verified' } | { kind: 'token_invalid' };

interface TokenRow {
  id: string;
  resident_id: string;
  used_at: Date | null;
  expires_at: Date;
}

export async function verifyEmail(deps: VerifyEmailDeps, token: string): Promise<VerifyEmailResult> {
  const now = deps.clock.now();
  const hash = tokenHash(token, deps.resetTokenSigningKey);
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query<TokenRow>(
      `SELECT t.id, t.resident_id, t.used_at, t.expires_at
         FROM auth_tokens t
         JOIN credentials c ON c.resident_id = t.resident_id
         JOIN residents r ON r.id = t.resident_id
        WHERE t.token_hash = $1 AND t.purpose = 'email_verification' AND r.deleted_at IS NULL
        FOR UPDATE OF t, c`,
      [hash],
    );
    const row = r.rows[0];
    if (!row || row.used_at !== null || row.expires_at.getTime() <= now.getTime()) {
      await client.query('ROLLBACK');
      return { kind: 'token_invalid' };
    }
    await client.query('UPDATE auth_tokens SET used_at = $2 WHERE id = $1', [row.id, now]);
    await client.query(
      `UPDATE credentials SET email_verified_at = COALESCE(email_verified_at, $2), updated_at = $2
        WHERE resident_id = $1`,
      [row.resident_id, now],
    );
    await client.query('COMMIT');
    return { kind: 'verified' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
