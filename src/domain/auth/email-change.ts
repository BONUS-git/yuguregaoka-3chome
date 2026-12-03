// FR-092 メールアドレスの変更の要求（YGO-124、ADR-0090 の D7・ADR-0102 の D6・D7、api.md §7 F-02、
// db.md §2 auth_tokens、async.md §4 J18）。経路は PUT /api/v1/me/email（routes/me.ts）。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
// - 1 つのトランザクションで、要求した住民の credentials の行を FOR UPDATE でロックしてから確かめる。
//   退去を受け付けた住民（residents.deleted_at あり）は何も書かない（経路は認証で先に 401 にする）。
// - 新しいアドレスが使用中なら、何も書かずに同じ結果（経路は同じ 202、ADR-0090 の D7）。使用中は、新しいアドレスの HMAC が
//   鍵輪のどれかの版で、どれかの credentials の行（自分の今のアドレス・確認が済まない登録・退去を受け付けた住民を含む）に
//   当たること [assumed]。確認のときに UNIQUE（email_hmac_key_version, email_hmac）でぶつかる値は、ここで先に除く。
// - 使用中でなければ、同じ住民の前の使っていない email_change の行を消し（async.md §4 J18 の冪等性）、新しいトークンの行
//   （new_email_*・mail_token_*、期限は発行から 24 時間 [assumed]、db.md §2）を書き、同じ接続で J18 `kind = email_change` を積む。
// - new_email_encrypted は EMAIL_KEYRING の AES-256-GCM で、AAD は `<resident_id>:email_change`（db.md §2 の
//   「resident_id と用途 email_change」）[assumed]。確認（verify-email.ts）は decryptNewEmail で戻す。
// - かかる時間はそろえない [assumed]（認証と再認証の要る経路で、住民ごと 3 回／1 時間の流量の制限が先にある）。
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { Keyring, WebKeyProvider } from '../../adapters/keys/index.js';
import type { Clock } from '../../clock.js';
import type { Enqueue } from '../../jobs/enqueue.js';
import { open, seal } from './aead.js';
import { emailHmacsAllVersions } from './email.js';
import { encryptMailToken, newToken, tokenHash } from './tokens.js';

/** 変更の確認のトークンの期限（発行から 24 時間、db.md §2 の auth_tokens.expires_at [assumed]）。 */
export const EMAIL_CHANGE_TTL_MS = 24 * 60 * 60 * 1000;

/** new_email_encrypted の AAD の用途（db.md §2）。 */
export const NEW_EMAIL_AAD_PURPOSE = 'email_change';

export interface EmailChangeDeps {
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: Clock;
  /** J18 を積む口。トランザクションの接続で積む。 */
  enqueue: Enqueue;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。token_hash の鍵。 */
  resetTokenSigningKey: string;
}

/** 使用中でも、送っても同じ結果（経路は同じ 202 と同じ本文を返す）。 */
export type EmailChangeResult = { kind: 'accepted' };

function newEmailAad(residentId: string): string {
  return `${residentId}:${NEW_EMAIL_AAD_PURPOSE}`;
}

/** 確かめる前の新しいアドレスを暗号化する（new_email_encrypted・new_email_key_version）。 */
export function encryptNewEmail(email: string, residentId: string, ring: Keyring): { value: Buffer; version: number } {
  return seal(Buffer.from(email, 'utf8'), newEmailAad(residentId), ring);
}

/** new_email_encrypted を戻す。住民の ID・鍵・保存値のどれかが違えば例外。 */
export function decryptNewEmail(stored: Buffer, version: number, residentId: string, ring: Keyring): string {
  return open(stored, version, newEmailAad(residentId), ring).toString('utf8');
}

/**
 * credentials（別名 c）を新しいアドレスの HMAC で絞る条件の SQL。鍵輪のすべての版の (版, 値) の組で引く（login.ts と同じ）。
 * 値は values に足し、その場所の `$n` を書く。
 */
export function emailHmacCondition(email: string, ring: Keyring, values: unknown[]): string {
  const pairs = emailHmacsAllVersions(email, ring).map((h) => {
    values.push(h.version, h.value);
    return `(c.email_hmac_key_version = $${values.length - 1} AND c.email_hmac = $${values.length})`;
  });
  return `(${pairs.join(' OR ')})`;
}

export async function requestEmailChange(
  deps: EmailChangeDeps,
  residentId: string,
  newEmail: string,
): Promise<EmailChangeResult> {
  const now = deps.clock.now();
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const me = await client.query(
      `SELECT c.resident_id
         FROM credentials c JOIN residents r ON r.id = c.resident_id
        WHERE c.resident_id = $1 AND r.deleted_at IS NULL
        FOR UPDATE OF c`,
      [residentId],
    );
    if (me.rows.length === 0) {
      await client.query('COMMIT');
      return { kind: 'accepted' };
    }

    const values: unknown[] = [];
    const condition = emailHmacCondition(newEmail, deps.keys.emailHmac, values);
    const inUse = await client.query(`SELECT 1 FROM credentials c WHERE ${condition} LIMIT 1`, values);
    if (inUse.rows.length > 0) {
      await client.query('COMMIT');
      return { kind: 'accepted' };
    }

    await client.query(`DELETE FROM auth_tokens WHERE resident_id = $1 AND purpose = 'email_change' AND used_at IS NULL`, [
      residentId,
    ]);
    // AAD に行の id を使うので、id は先に作って入れる（mail-token-request.ts と同じ）。
    const token = newToken();
    const authTokenId = randomUUID();
    const mailToken = encryptMailToken(token, authTokenId, deps.keys.email);
    const sealed = encryptNewEmail(newEmail, residentId, deps.keys.email);
    await client.query(
      `INSERT INTO auth_tokens (id, token_hash, resident_id, purpose, new_email_encrypted, new_email_key_version,
                                created_at, expires_at, mail_token_encrypted, mail_token_key_version)
       VALUES ($1, $2, $3, 'email_change', $4, $5, $6, $7, $8, $9)`,
      [
        authTokenId,
        tokenHash(token, deps.resetTokenSigningKey),
        residentId,
        sealed.value,
        sealed.version,
        now,
        new Date(now.getTime() + EMAIL_CHANGE_TTL_MS),
        mailToken.value,
        mailToken.version,
      ],
    );
    // 中身は ID だけ（トークンとメールアドレスを含めない、security.md §2.5）。
    await deps.enqueue(client, { name: 'mail.send', data: { kind: 'email_change', auth_token_id: authTokenId } });
    await client.query('COMMIT');
    return { kind: 'accepted' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
