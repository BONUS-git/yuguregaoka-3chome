// FR-010 使われたことのない住所の登録（YGO-090、ADR-0082 の D3・ADR-0102 の D8、api.md §7 F-02）。
// 1 つのトランザクションで residents・credentials・addresses（active）・tenancies（is_current）を書く。
// 確かめる順: パスワードのハッシュ（トランザクションの前に必ず計算）→ 期限切れの登録の削除 → 住所（409）→ メールアドレス。
// 期限切れの確認が済まない登録（要求の住所か要求のメールアドレスに当たるもの）は、割り当ての前に同じトランザクションで
// 消す（YGO-092、ADR-0087 の D5）。時刻は時計の値で比べる（ADR-0112）。
// 新しい登録は同じトランザクションで確認のトークン（auth_tokens と送る前のトークンの列）を書き、J18 `mail.send` を
// `{kind: 'email_verification', auth_token_id}` で積む（YGO-094、ADR-0102 の D6・D7、async.md §4 J18）。
// email_verified_at は NULL のまま。流量の制限は経路（routes/registrations.ts）が先に確かめる。
// メールアドレスの照合（期限切れの登録の削除と使用中の確かめ）は、鍵輪のすべての版の (版, 値) の組で引く。HMAC の鍵の
// 入れ替えのあいだも、前の版で入った行を使用中として見つける（db.md §2・environment.md §8.3、YGO-138）。
// 書き込む email_hmac はいま使う版の値。使用中なら何も作らず、住所も押さえず、新しい登録と同じ結果にする（ADR-0080 の D4）。
// 使用中のときは、住所の割り当てを戻して同じトランザクションで持ち主への J18 `mail.send`
// `{kind: 'registration_attempt_notice', resident_id}` だけを積む。同時の登録で credentials の UNIQUE に負けたときは、
// 巻き戻したあと別の短いトランザクションで、先にコミットした登録の住民に同じ知らせを積む（ADR-0102 の D8、YGO-141）。
// 400・409・429 では積まない。
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { WebKeyProvider } from '../../adapters/keys/index.js';
import { type Clock, jstDateOf } from '../../clock.js';
import type { Enqueue } from '../../jobs/enqueue.js';
import { emailHmac, emailHmacPairsCondition, emailHmacsAllVersions, encryptEmail } from '../auth/email.js';
import { hashPassword } from '../auth/password.js';
import { EMAIL_VERIFICATION_TTL_MS, encryptMailToken, newToken, tokenHash } from '../auth/tokens.js';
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
  /** J18 を積む口（YGO-081）。登録のトランザクションの接続で積む。 */
  enqueue: Enqueue;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。token_hash の鍵。 */
  resetTokenSigningKey: string;
}

const EMAIL_IN_USE_CONSTRAINT = 'credentials_email_hmac_key';

export async function register(deps: RegistrationDeps, input: RegistrationInput): Promise<RegistrationResult> {
  // 使用中のメールアドレスでも同じに計算し、かかる時間で分けない（ADR-0102 の D8）。
  const passwordHash = await hashPassword(input.password);
  const now = deps.clock.now();
  const hmac = emailHmac(input.email, deps.keys.emailHmac);
  const hmacs = emailHmacsAllVersions(input.email, deps.keys.emailHmac);
  const token = newToken();
  const hash = tokenHash(token, deps.resetTokenSigningKey);

  let lostEmailRace = false;
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    // 期限を過ぎた確認が済まない登録が要求の住所かメールアドレスを持っていれば、先に消す（ADR-0087 の D5）。
    // 期限の前の登録は残るので、その住所は下の INSERT で 409 になる。
    await purgeExpiredUnverifiedRegistrations(client, now, { address: input.address, emailHmacs: hmacs });
    // 使用中のメールアドレスのとき、住所の割り当てだけを戻す地点（期限切れの登録の削除は残す、ADR-0087 の D5）。
    await client.query('SAVEPOINT before_address');
    // 住所を押さえる。行があれば（同時の登録で先に入った行を含む）何も返らず 409（ADR-0082 の D3）。
    // 行の状態を問わず同じ 409（vacant_* も、FR-007・ADR-0062 の D3）。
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

    // 使用中のメールアドレス（409 のあと、ADR-0102 の D8 の順）: 鍵輪のどれかの版で、どれかの credentials の行に当たる。
    // 当たれば住所の割り当てを戻し、同じトランザクションで持ち主（当たった行の resident_id）への知らせ
    // （J18 registration_attempt_notice）だけを積んで、新しい登録と同じ結果にする（ADR-0102 の D8）。
    const inUseValues: unknown[] = [];
    const inUse = await client.query<{ resident_id: string }>(
      `SELECT c.resident_id FROM credentials c WHERE ${emailHmacPairsCondition(hmacs, inUseValues)} LIMIT 1`,
      inUseValues,
    );
    if (inUse.rows.length > 0) {
      await client.query('ROLLBACK TO SAVEPOINT before_address');
      await enqueueAttemptNotice(deps, client, inUse.rows[0]!.resident_id);
      await client.query('COMMIT');
      return { kind: 'accepted' };
    }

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
    // 確認のトークン。期限は credentials.created_at（= now）から 24 時間（ADR-0087 の D1）。
    // AAD に行の id を使うので、id は先に作って入れる。
    const authTokenId = randomUUID();
    const mailToken = encryptMailToken(token, authTokenId, deps.keys.email);
    await client.query(
      `INSERT INTO auth_tokens (id, token_hash, resident_id, purpose, created_at, expires_at,
                                mail_token_encrypted, mail_token_key_version)
       VALUES ($1, $2, $3, 'email_verification', $4, $5, $6, $7)`,
      [
        authTokenId,
        hash,
        residentId,
        now,
        new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
        mailToken.value,
        mailToken.version,
      ],
    );
    // 中身は ID だけ（トークンとメールアドレスを含めない、security.md §2.5）。
    await deps.enqueue(client, { name: 'mail.send', data: { kind: 'email_verification', auth_token_id: authTokenId } });
    await client.query('COMMIT');
    return { kind: 'accepted' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    const err = e as { code?: string; constraint?: string };
    if (err.code === '23505' && err.constraint === EMAIL_IN_USE_CONSTRAINT) {
      // 同時の登録で、上の確かめのあとに同じメールアドレスの行が先に入ったとき: 使用中と同じに扱う（ADR-0080 の D4）。
      // 持ち主への知らせは、巻き戻したあと別の短いトランザクションで積む（下、ADR-0102 の D8）。
      lostEmailRace = true;
    } else {
      throw e;
    }
  } finally {
    client.release();
  }
  if (lostEmailRace) {
    await notifyRaceWinner(deps, hmacs);
  }
  return { kind: 'accepted' };
}

// 持ち主への知らせ。中身は resident_id だけ（メールアドレスを含めない、security.md §2.5）。
async function enqueueAttemptNotice(deps: RegistrationDeps, client: pg.PoolClient, residentId: string): Promise<void> {
  await deps.enqueue(client, {
    name: 'mail.send',
    data: { kind: 'registration_attempt_notice', resident_id: residentId },
  });
}

// 同時の登録で負けた側: 先にコミットした登録の resident_id を引いて知らせを積む。行がなければ（その間に消えた）積まない。
// 失敗は、新しい登録で積む口が失敗したときと同じに投げる（経路が 500 にする）。
async function notifyRaceWinner(
  deps: RegistrationDeps,
  hmacs: ReturnType<typeof emailHmacsAllVersions>,
): Promise<void> {
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const values: unknown[] = [];
    const owner = await client.query<{ resident_id: string }>(
      `SELECT c.resident_id FROM credentials c WHERE ${emailHmacPairsCondition(hmacs, values)} LIMIT 1`,
      values,
    );
    if (owner.rows.length > 0) {
      await enqueueAttemptNotice(deps, client, owner.rows[0]!.resident_id);
    }
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
