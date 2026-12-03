// FR-091 メールの確認の完了と FR-092 メールアドレスの変更の確認（YGO-097・YGO-124、ADR-0080 の D6・ADR-0087・
// ADR-0090 の D7・ADR-0102 の D6・D7、api.md §7、db.md §2 auth_tokens）。
// - リンクのトークンの鍵付きハッシュ（tokens.ts の tokenHash、RESET_TOKEN_SIGNING_KEY）で、purpose が email_verification か
//   email_change の auth_tokens を引く（password_reset のトークンは引かない）。
// - 違う・期限が切れた・使ったトークンはどれも token_invalid（経路は 1 つの定数の本文で 400 を返す）。
//   期限は expires_at > now のときだけ通す（ちょうど 24 時間は切れている。J18 の「ちょうど 24 時間は送らない」とそろう）。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
// - auth_tokens と credentials の行を FOR UPDATE でロックしてから確かめるので、同じトークンが同時に来ても
//   通るのは片方だけで、期限切れの登録の削除（registrations/expired.ts）と同時に動いても確認の済んだ登録は消えない。
// - 退去を受け付けた住民（residents.deleted_at あり）のトークンは引かない（token_invalid）[assumed]。
// email_verification:
// - 1 つのトランザクションで auth_tokens.used_at と credentials.email_verified_at を書く。
// - すでに確認済みの credentials は、最初の email_verified_at を残す [assumed]。
// email_change（YGO-124）:
// - 1 つのトランザクションで、auth_tokens.used_at と前のアドレスの暗号文（old_email_*。AAD は `<auth_tokens.id>:email_change_notice`
//   [assumed]）を書き、credentials を新しいアドレス（email_encrypted と、いま使う版の email_hmac）に書き換え、J18
//   `kind = email_change_notice` を積む（ADR-0102 の D7）。email_verified_at は変えない（新しいアドレスはこのリンクで確かめた）。
// - 要求のあとに新しいアドレスがほかの住民の credentials に使われた（登録・ほかの住民の変更）なら、何も変えずに token_invalid [assumed]。
//   鍵輪のどれかの版の HMAC が当たるかを先に確かめ、同時の書き込みで UNIQUE に負けたときも巻き戻して token_invalid にする。
import type pg from 'pg';
import type { Keyring, WebKeyProvider } from '../../adapters/keys/index.js';
import type { Clock } from '../../clock.js';
import type { Enqueue } from '../../jobs/enqueue.js';
import { open, seal } from './aead.js';
import { decryptEmail, emailHmac, encryptEmail } from './email.js';
import { decryptNewEmail, emailHmacCondition } from './email-change.js';
import { tokenHash } from './tokens.js';

export interface VerifyEmailDeps {
  db: pg.Pool;
  clock: Clock;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。 */
  resetTokenSigningKey: string;
  /** 新しいアドレスの復号・前のアドレスの暗号化・HMAC（email_change の確認で使う）。 */
  keys: WebKeyProvider;
  /** J18 `email_change_notice` を積む口。トランザクションの接続で積む。 */
  enqueue: Enqueue;
}

export type VerifyEmailResult = { kind: 'verified' } | { kind: 'token_invalid' };

/** old_email_encrypted の AAD の用途（db.md §2）。 */
export const OLD_EMAIL_AAD_PURPOSE = 'email_change_notice';

function oldEmailAad(authTokenId: string): string {
  return `${authTokenId}:${OLD_EMAIL_AAD_PURPOSE}`;
}

/** 前のアドレスを暗号化する（old_email_encrypted・old_email_key_version）。 */
export function encryptOldEmail(email: string, authTokenId: string, ring: Keyring): { value: Buffer; version: number } {
  return seal(Buffer.from(email, 'utf8'), oldEmailAad(authTokenId), ring);
}

/** old_email_encrypted を戻す（J18 `email_change_notice`）。行の id・鍵・保存値のどれかが違えば例外。 */
export function decryptOldEmail(stored: Buffer, version: number, authTokenId: string, ring: Keyring): string {
  return open(stored, version, oldEmailAad(authTokenId), ring).toString('utf8');
}

interface TokenRow {
  id: string;
  resident_id: string;
  purpose: 'email_verification' | 'email_change';
  used_at: Date | null;
  expires_at: Date;
  new_email_encrypted: Buffer | null;
  new_email_key_version: number | null;
  email_encrypted: Buffer;
  email_key_version: number;
}

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: unknown }).code === UNIQUE_VIOLATION;
}

export async function verifyEmail(deps: VerifyEmailDeps, token: string): Promise<VerifyEmailResult> {
  const now = deps.clock.now();
  const hash = tokenHash(token, deps.resetTokenSigningKey);
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query<TokenRow>(
      `SELECT t.id, t.resident_id, t.purpose, t.used_at, t.expires_at, t.new_email_encrypted, t.new_email_key_version,
              c.email_encrypted, c.email_key_version
         FROM auth_tokens t
         JOIN credentials c ON c.resident_id = t.resident_id
         JOIN residents r ON r.id = t.resident_id
        WHERE t.token_hash = $1 AND t.purpose IN ('email_verification', 'email_change') AND r.deleted_at IS NULL
        FOR UPDATE OF t, c`,
      [hash],
    );
    const row = r.rows[0];
    if (!row || row.used_at !== null || row.expires_at.getTime() <= now.getTime()) {
      await client.query('ROLLBACK');
      return { kind: 'token_invalid' };
    }
    if (row.purpose === 'email_change') {
      const changed = await applyEmailChange(deps, client, row, now);
      if (!changed) {
        await client.query('ROLLBACK');
        return { kind: 'token_invalid' };
      }
      await client.query('COMMIT');
      return { kind: 'verified' };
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

/**
 * email_change の確認の書き込み（トランザクションの中）。新しいアドレスがほかの住民に使われていれば false
 * （呼ぶ側が巻き戻す）。UNIQUE に負けたときも false。
 */
async function applyEmailChange(deps: VerifyEmailDeps, client: pg.PoolClient, row: TokenRow, now: Date): Promise<boolean> {
  if (row.new_email_encrypted === null || row.new_email_key_version === null) return false;
  const newEmail = decryptNewEmail(row.new_email_encrypted, row.new_email_key_version, row.resident_id, deps.keys.email);
  const values: unknown[] = [row.resident_id];
  const condition = emailHmacCondition(newEmail, deps.keys.emailHmac, values);
  const inUse = await client.query(`SELECT 1 FROM credentials c WHERE c.resident_id <> $1 AND ${condition} LIMIT 1`, values);
  if (inUse.rows.length > 0) return false;

  const oldEmail = decryptEmail(row.email_encrypted, row.email_key_version, row.resident_id, deps.keys.email);
  const oldSealed = encryptOldEmail(oldEmail, row.id, deps.keys.email);
  const newSealed = encryptEmail(newEmail, row.resident_id, deps.keys.email);
  const newHmac = emailHmac(newEmail, deps.keys.emailHmac);

  await client.query(
    `UPDATE auth_tokens SET used_at = $2, old_email_encrypted = $3, old_email_key_version = $4 WHERE id = $1`,
    [row.id, now, oldSealed.value, oldSealed.version],
  );
  try {
    await client.query(
      `UPDATE credentials
          SET email_encrypted = $2, email_key_version = $3, email_hmac = $4, email_hmac_key_version = $5, updated_at = $6
        WHERE resident_id = $1`,
      [row.resident_id, newSealed.value, newSealed.version, newHmac.value, newHmac.version, now],
    );
  } catch (e) {
    // 呼ぶ側がトランザクションごと巻き戻す。
    if (isUniqueViolation(e)) return false;
    throw e;
  }
  // 中身は ID だけ（前のアドレスを含めない、security.md §2.5）。
  await deps.enqueue(client, { name: 'mail.send', data: { kind: 'email_change_notice', auth_token_id: row.id } });
  return true;
}
