// FR-010 期限切れの確認が済まない登録を消す（YGO-092、ADR-0087 の D1・D4〜D6、ADR-0112）。
// 登録の経路（D5、割り当ての前・同じトランザクション）と J14 `retention.purge`（D4）の両方がこの関数を呼ぶ。
// - トランザクションを開く・閉じるのは呼び出し側。この関数は渡された接続の中で行をロックして消すだけ。
// - 時刻は呼び出し側の時計の値（now）を引数で渡し、DB の now() は使わない（ADR-0112）。
// - 期限は credentials.created_at から 24 時間。ちょうど 24 時間の登録はまだ住所を押さえる（created_at < now - 24h だけ消す）。
// - erasure_log には書かない（ADR-0087 の D4）。
// 消す順は外部キーの指す側から: auth_tokens → tenancies → addresses → credentials → residents。
// resident_interests（M5）を作るチケットが auth_tokens の次に足す（gaps.md G-089）。
// address_book_daily_counts（M5）は residents の削除の CASCADE で消える（ADR-0087 の D4）。
import type pg from 'pg';
import { emailHmacPairsCondition } from '../auth/email.js';

/** 確認が済まない登録が住所を押さえる時間（ADR-0087 の D1）。 */
export const UNVERIFIED_HOLD_MS = 24 * 60 * 60 * 1000;

/**
 * 消す登録の選び方。J14 は住民の ID、登録の経路は要求の住所かメールアドレスの HMAC（ADR-0087 の D5）。
 * HMAC は鍵輪のすべての版の (版, 値) の組で渡し、鍵の入れ替えのあいだ前の版で入った登録も見つける（environment.md §8.3）。
 */
export type ExpiredMatch =
  | { residentId: string }
  | { address: string; emailHmacs: readonly { version: number; value: Buffer }[] };

/** その時刻で期限を過ぎたとみなす credentials.created_at の上限（これより前なら期限切れ）。 */
export function unverifiedCutoff(now: Date): Date {
  return new Date(now.getTime() - UNVERIFIED_HOLD_MS);
}

/**
 * 期限を過ぎた確認が済まない登録のうち match に当たるものを消し、消した登録の数を返す。
 * credentials の行を FOR UPDATE でロックしてから条件を確かめ直すので、同時に確認が済んだ登録・
 * 別のトランザクションが先に消した登録は消さない。
 */
export async function purgeExpiredUnverifiedRegistrations(
  tx: pg.ClientBase,
  now: Date,
  match: ExpiredMatch,
): Promise<number> {
  const cutoff = unverifiedCutoff(now);
  let found: pg.QueryResult<{ resident_id: string }>;
  if ('residentId' in match) {
    found = await tx.query<{ resident_id: string }>(
      `SELECT c.resident_id FROM credentials c
       WHERE c.email_verified_at IS NULL AND c.created_at < $1 AND c.resident_id = $2
       FOR UPDATE OF c`,
      [cutoff, match.residentId],
    );
  } else {
    const values: unknown[] = [cutoff, match.address];
    const byEmail = emailHmacPairsCondition(match.emailHmacs, values);
    found = await tx.query<{ resident_id: string }>(
      `SELECT c.resident_id FROM credentials c
       WHERE c.email_verified_at IS NULL AND c.created_at < $1
         AND (${byEmail}
              OR EXISTS (SELECT 1 FROM tenancies t JOIN addresses a ON a.id = t.address_id
                         WHERE t.resident_id = c.resident_id AND a.address_text = $2))
       FOR UPDATE OF c`,
      values,
    );
  }
  const ids = found.rows.map((r) => r.resident_id);
  if (ids.length === 0) return 0;

  await tx.query('DELETE FROM auth_tokens WHERE resident_id = ANY($1::uuid[])', [ids]);
  const t = await tx.query<{ address_id: string }>(
    'DELETE FROM tenancies WHERE resident_id = ANY($1::uuid[]) RETURNING address_id',
    [ids],
  );
  const addressIds = [...new Set(t.rows.map((r) => r.address_id))];
  if (addressIds.length > 0) {
    // 確認が済まない登録の住所は、その登録が初めて割り当てた住所なので、ほかの居住記録は指さない。
    // 念のため、ほかの行が指す住所は残す [assumed]。
    await tx.query(
      `DELETE FROM addresses a WHERE a.id = ANY($1::uuid[])
       AND NOT EXISTS (SELECT 1 FROM tenancies t WHERE t.address_id = a.id)`,
      [addressIds],
    );
  }
  await tx.query('DELETE FROM credentials WHERE resident_id = ANY($1::uuid[])', [ids]);
  await tx.query('DELETE FROM residents WHERE id = ANY($1::uuid[])', [ids]);
  return ids.length;
}

/** J14 が 1 回の問い合わせで引く登録の数（async.md §4 J14 の 1,000 件ずつ）。 */
export const EXPIRED_BATCH_SIZE = 1000;

/**
 * 期限を過ぎた確認が済まない登録の住民の ID を、多くて limit 件引く（ロックしない。消すのは 1 件ずつのトランザクション）。
 * exclude は同じ回の中で消せなかった登録。除かないと、古い順に引くので同じ行を何度も引き続ける（YGO-142）。
 */
export async function findExpiredUnverifiedResidents(
  db: pg.Pool | pg.ClientBase,
  now: Date,
  limit: number = EXPIRED_BATCH_SIZE,
  exclude: readonly string[] = [],
): Promise<string[]> {
  const r = await db.query<{ resident_id: string }>(
    `SELECT resident_id FROM credentials
     WHERE email_verified_at IS NULL AND created_at < $1
       AND NOT (resident_id = ANY($2::uuid[]))
     ORDER BY created_at, resident_id LIMIT $3`,
    [unverifiedCutoff(now), exclude, limit],
  );
  return r.rows.map((x) => x.resident_id);
}
