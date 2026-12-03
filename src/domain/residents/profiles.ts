// ほかの住民のプロフィール（GET /api/v1/profiles/{address}、YGO-110、api.md §7 F-01、FR-008）。
// - 返すのは住所・ニックネーム・自己紹介だけ。ID の列は SELECT しない（api.md §5）。
// - 次はどれも undefined（経路は同じ本文の 404 にする、ADR-0084 の D16）[assumed]:
//   プールにない・解釈できない住所、addresses に行がない住所、空き家（status が active・dormant でない）、
//   今の居住記録がない住所、退去を受け付けた住民、メールアドレスの確認が済んでいない登録。
// - age（ADR-0093 の D4）の見せる条件は郵便受け（M3）を使うので、M1 では満たすことがなく、項目を返さない。
//   誕生日はどの住民にも返さない。
import type pg from 'pg';
import { parseAddress } from '../addresses/pool.js';

export interface Profile {
  address: string;
  nickname: string | null;
  bio: string | null;
}

export async function getProfile(db: pg.Pool, address: unknown): Promise<Profile | undefined> {
  const parsed = parseAddress(address);
  if (parsed.kind !== 'in_pool') return undefined;
  const r = await db.query<Profile>(
    `SELECT a.address_text AS address, r.nickname, r.bio
       FROM addresses a
       JOIN tenancies t ON t.address_id = a.id AND t.is_current
       JOIN residents r ON r.id = t.resident_id
      WHERE a.address_text = $1
        AND a.status IN ('active', 'dormant')
        AND r.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM credentials c WHERE c.resident_id = r.id AND c.email_verified_at IS NOT NULL)`,
    [parsed.text],
  );
  const row = r.rows[0];
  return row ? { address: row.address, nickname: row.nickname, bio: row.bio } : undefined;
}
