// 確認のメールの送り直しと再設定の依頼が共有する手順（YGO-120、ADR-0080 の D4・D7・ADR-0087 の D2・ADR-0102 の D6・D7）。
// - 時刻は clock.now() を 1 回だけ読み、SQL の引数で渡す（DB の now() は使わない、ADR-0112）。
// - メールアドレスの HMAC を鍵輪のすべての版で作り、(版, 値) の組で credentials を引く（login.ts と同じ、db.md §2）。
//   退去を受け付けた住民（residents.deleted_at あり）は引かない。
// - 1 つのトランザクションで、当たった credentials の行を FOR UPDATE でロックし、その住民の同じ purpose の使っていない
//   トークンの行を消してから、新しいトークンの行（送る前のトークンの列を含む）を書き、同じ接続で J18 `mail.send` を積む。
//   同じ住民への依頼が同時に来ても、ロックで 1 つずつ動くので、使っていない行は最後の 1 つだけ残る。
// - 当たらなければ何も書かない。呼ぶ側の応答は当たっても当たらなくても同じ（ADR-0080 の D4）。
//   かかる時間はそろえない [assumed]（ハッシュの計算がなく、流量の制限で時間による探りが限られる。security.md §3.1）。
// - 当たりが複数（鍵の入れ替えのあいだの別々の住民）なら、古い順に 1 行 [assumed]。
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import type { WebKeyProvider } from '../../adapters/keys/index.js';
import type { Clock } from '../../clock.js';
import type { Enqueue } from '../../jobs/enqueue.js';
import { emailHmacsAllVersions } from './email.js';
import { encryptMailToken, newToken, tokenHash } from './tokens.js';

export interface MailTokenRequestDeps {
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: Clock;
  /** J18 を積む口（YGO-081）。トランザクションの接続で積む。 */
  enqueue: Enqueue;
  /** config.resetTokenSigningKey（RESET_TOKEN_SIGNING_KEY）。token_hash の鍵。 */
  resetTokenSigningKey: string;
}

/** 当たっても当たらなくても同じ結果（経路は同じ 202 と同じ本文を返す）。 */
export type MailTokenRequestResult = { kind: 'accepted' };

export interface MailTokenRequestSpec {
  purpose: 'email_verification' | 'password_reset';
  /**
   * credentials（別名 c）を絞る条件の SQL。値は bind で引数にして、その場所の `$n` を書く。
   * 要求の値（メールアドレス）は入れない。
   */
  condition(bind: (value: unknown) => string, now: Date): string;
  /** 新しい行の expires_at。createdAt は credentials.created_at。 */
  expiresAt(now: Date, createdAt: Date): Date;
}

interface CredentialRow {
  resident_id: string;
  created_at: Date;
}

export async function requestMailToken(
  deps: MailTokenRequestDeps,
  spec: MailTokenRequestSpec,
  email: string,
): Promise<MailTokenRequestResult> {
  const now = deps.clock.now();
  const values: unknown[] = [];
  const bind = (value: unknown): string => {
    values.push(value);
    return `$${values.length}`;
  };
  const condition = spec.condition(bind, now);
  const pairs = emailHmacsAllVersions(email, deps.keys.emailHmac).map(
    (h) => `(c.email_hmac_key_version = ${bind(h.version)} AND c.email_hmac = ${bind(h.value)})`,
  );

  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    const r = await client.query<CredentialRow>(
      `SELECT c.resident_id, c.created_at
         FROM credentials c JOIN residents r ON r.id = c.resident_id
        WHERE r.deleted_at IS NULL AND (${condition}) AND (${pairs.join(' OR ')})
        ORDER BY c.created_at, c.resident_id
        LIMIT 1
        FOR UPDATE OF c`,
      values,
    );
    const row = r.rows[0];
    if (row === undefined) {
      await client.query('COMMIT');
      return { kind: 'accepted' };
    }

    await client.query(`DELETE FROM auth_tokens WHERE resident_id = $1 AND purpose = $2 AND used_at IS NULL`, [
      row.resident_id,
      spec.purpose,
    ]);
    // AAD に行の id を使うので、id は先に作って入れる（register.ts と同じ）。
    const token = newToken();
    const authTokenId = randomUUID();
    const mailToken = encryptMailToken(token, authTokenId, deps.keys.email);
    await client.query(
      `INSERT INTO auth_tokens (id, token_hash, resident_id, purpose, created_at, expires_at,
                                mail_token_encrypted, mail_token_key_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        authTokenId,
        tokenHash(token, deps.resetTokenSigningKey),
        row.resident_id,
        spec.purpose,
        now,
        spec.expiresAt(now, row.created_at),
        mailToken.value,
        mailToken.version,
      ],
    );
    // 中身は ID だけ（トークンとメールアドレスを含めない、security.md §2.5）。
    await deps.enqueue(client, { name: 'mail.send', data: { kind: spec.purpose, auth_token_id: authTokenId } });
    await client.query('COMMIT');
    return { kind: 'accepted' };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
