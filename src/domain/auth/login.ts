// FR-092 ログイン（YGO-095、ADR-0080 の D4・D5・ADR-0090、api.md §7 F-02、security.md §3.1・§3.3）。
// - メールアドレスの HMAC を鍵輪のすべての版で作り、(版, 値) の組で credentials を引く（db.md §2・environment.md §8.3）。
//   退去を受け付けた住民（residents.deleted_at あり）は引かない（見つからないのと同じ 401）[assumed]。
// - 失敗（アドレスがない・パスワードが違う・確認が済んでいない・退去を受け付けた住民）はどれも同じ unauthenticated。
//   かかる時間で分けないため、見つからないときも起動のあと 1 度だけ作るダミーのハッシュで照合し、
//   確認が済んでいない住民もパスワードを照合してから断る [assumed]。
// - 通れば 1 つのトランザクションで sessions の行と residents.last_login_at を書く。時刻はどれも clock.now()。
//   reauthenticated_at はログインの時刻（ADR-0090 の D5）。second_factor_at は NULL のまま（二要素認証は別のチケット）。
// - 流量の制限は経路（routes/sessions.ts）が先に確かめる。
import { randomBytes } from 'node:crypto';
import type pg from 'pg';
import type { WebKeyProvider } from '../../adapters/keys/index.js';
import type { Clock } from '../../clock.js';
import { emailHmacsAllVersions } from './email.js';
import { hashPassword, verifyPassword } from './password.js';
import { newSessionToken, sessionExpiresAt, sessionTokenHash } from './sessions.js';

export interface LoginDeps {
  db: pg.Pool;
  keys: WebKeyProvider;
  clock: Clock;
}

export interface LoginInput {
  email: string;
  password: string;
}

export type LoginResult = { kind: 'ok'; token: string } | { kind: 'unauthenticated' };

// 長すぎる値はハッシュを計算せずに断る（登録の上限と同じ）[assumed]。
export const LOGIN_EMAIL_MAX_LENGTH = 254;
export const LOGIN_PASSWORD_MAX_LENGTH = 1024;

let dummyHash: Promise<string> | undefined;

/** 住民が見つからないときに照合するハッシュ（起動のあと 1 度だけ、乱数のパスワードから作る）。 */
function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(24).toString('base64url'));
  return dummyHash;
}

interface CredentialRow {
  resident_id: string;
  password_hash: string;
  email_verified_at: Date | null;
}

export async function login(deps: LoginDeps, input: LoginInput): Promise<LoginResult> {
  if (input.email.length > LOGIN_EMAIL_MAX_LENGTH || [...input.password].length > LOGIN_PASSWORD_MAX_LENGTH) {
    return { kind: 'unauthenticated' };
  }
  const hmacs = emailHmacsAllVersions(input.email, deps.keys.emailHmac);
  const values: unknown[] = [];
  const pairs = hmacs.map((h) => {
    values.push(h.version, h.value);
    return `(c.email_hmac_key_version = $${values.length - 1} AND c.email_hmac = $${values.length})`;
  });
  // 当たりが複数（鍵の入れ替えのあいだの別々の住民）なら、確認済みを先に、古い順に 1 行 [assumed]。
  const r = await deps.db.query<CredentialRow>(
    `SELECT c.resident_id, c.password_hash, c.email_verified_at
       FROM credentials c JOIN residents r ON r.id = c.resident_id
      WHERE r.deleted_at IS NULL AND (${pairs.join(' OR ')})
      ORDER BY (c.email_verified_at IS NULL), c.created_at, c.resident_id
      LIMIT 1`,
    values,
  );
  const row = r.rows[0];
  const ok = await verifyPassword(input.password, row?.password_hash ?? (await dummyPasswordHash()));
  if (!row || !ok || row.email_verified_at === null) return { kind: 'unauthenticated' };

  const now = deps.clock.now();
  const token = newSessionToken();
  const client = await deps.db.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO sessions (token_hash, resident_id, created_at, last_seen_at, expires_at, reauthenticated_at)
       VALUES ($1, $2, $3, $3, $4, $3)`,
      [sessionTokenHash(token), row.resident_id, now, sessionExpiresAt(now, now)],
    );
    await client.query('UPDATE residents SET last_login_at = $2 WHERE id = $1', [row.resident_id, now]);
    await client.query('COMMIT');
  } catch (e) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
  return { kind: 'ok', token };
}
