// FR-010 使われたことのない住所の登録（YGO-090、ADR-0082 の D3・ADR-0102 の D8、api.md §7 F-02）。
// 1 つのトランザクションで residents・credentials・addresses（active）・tenancies（is_current）を書く。
// 確かめる順: パスワードのハッシュ（トランザクションの前に必ず計算）→ 期限切れの登録の削除 → 住所（409）→ メールアドレス。
// 期限切れの確認が済まない登録（要求の住所か要求のメールアドレスに当たるもの）は、割り当ての前に同じトランザクションで
// 消す（YGO-092、ADR-0087 の D5）。時刻は時計の値で比べる（ADR-0112）。
// まだ作らないもの: auth_tokens と J18 と流量の制限（YGO-094）。
import type pg from 'pg';
import type { WebKeyProvider } from '../../adapters/keys/index.js';
import { type Clock, jstDateOf } from '../../clock.js';
import { emailHmac, encryptEmail } from '../auth/email.js';
import { hashPassword } from '../auth/password.js';
import { purgeExpiredUnverifiedRegistrations } from './expired.js';

export interface RegistrationInput {
  /** プールにある住所（経路が parseAddress で確かめた文字列）。 */
  address: string;
  email: string;
  password: string;
  age: number;
  birthdayMonth: number;
  birthdayDay: number;
}

export type RegistrationResult = { kind: 'accepted' } | { kind: 'conflict' };

export interface RegistrationDeps {
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: Clock;
}

const EMAIL_IN_USE_CONSTRAINT = 'credentials_email_hmac_key';

export async function register(deps: RegistrationDeps, input: RegistrationInput): Promise<RegistrationResult> {
  // 使用中のメールアドレスでも同じに計算し、かかる時間で分けない（ADR-0102 の D8）。
  const passwordHash = await hashPassword(input.password);
  const now = deps.clock.now();
  const hmac = emailHmac(input.email, deps.keys.emailHmac);

  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    // 期限を過ぎた確認が済まない登録が要求の住所かメールアドレスを持っていれば、先に消す（ADR-0087 の D5）。
    // 期限の前の登録は残るので、その住所は下の INSERT で 409 になる。
    await purgeExpiredUnverifiedRegistrations(client, now, { address: input.address, emailHmac: hmac });
    // 住所を押さえる。行があれば（同時の登録で先に入った行を含む）何も返らず 409（ADR-0082 の D3）。
    const a = await client.query<{ id: string }>(
      `INSERT INTO addresses (address_text, status, created_at) VALUES ($1, 'active', $2)
       ON CONFLICT (address_text) DO NOTHING RETURNING id`,
      [input.address, now],
    );
    if (a.rows.length === 0) {
      await client.query('ROLLBACK');
      return { kind: 'conflict' };
    }
    const addressId = a.rows[0]!.id;

    const r = await client.query<{ id: string }>(
      `INSERT INTO residents (age_at_registration, age_base_date, birthday_month, birthday_day, created_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [input.age, jstDateOf(now), input.birthdayMonth, input.birthdayDay, now],
    );
    const residentId = r.rows[0]!.id;

    const enc = encryptEmail(input.email, residentId, deps.keys.email);
    await client.query(
      `INSERT INTO credentials (resident_id, email_encrypted, email_key_version, email_hmac, email_hmac_key_version,
                                password_hash, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $7)`,
      [residentId, enc.value, enc.version, hmac.value, hmac.version, passwordHash, now],
    );
    await client.query(
      `INSERT INTO tenancies (resident_id, address_id, started_at, is_current) VALUES ($1, $2, $3, true)`,
      [residentId, addressId, now],
    );
    await client.query('COMMIT');
    return { kind: 'accepted' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505' && err.constraint === EMAIL_IN_USE_CONSTRAINT) {
      // 使用中のメールアドレス（暫定）: どの行も作らず、住所も押さえず、新しい登録と同じ結果にする（ADR-0080 の D4）。
      // 持ち主への知らせ（J18 registration_attempt_notice）は TC-027（FR-092）のチケットで足す。
      return { kind: 'accepted' };
    }
    throw e;
  } finally {
    client.release();
  }
}
