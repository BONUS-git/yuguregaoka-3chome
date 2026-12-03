// 本人のプロフィール（GET /api/v1/me、YGO-098、api.md §7 F-02、FR-001）。
// - 今の居住記録（tenancies.is_current）の住所と、ニックネーム・自己紹介だけを読む。ID の列は SELECT しない（api.md §5）。
// - age・birthday（FR-113・FR-127、ADR-0093）は YGO-113・YGO-114 が足す。
// - 今の居住記録がなければ undefined（経路は 401 にする [assumed]）。
import type pg from 'pg';

export interface Me {
  address: string;
  nickname: string | null;
  bio: string | null;
}

export async function getMe(db: pg.Pool, residentId: string): Promise<Me | undefined> {
  const r = await db.query<Me>(
    `SELECT a.address_text AS address, r.nickname, r.bio
       FROM residents r
       JOIN tenancies t ON t.resident_id = r.id AND t.is_current
       JOIN addresses a ON a.id = t.address_id
      WHERE r.id = $1 AND r.deleted_at IS NULL`,
    [residentId],
  );
  const row = r.rows[0];
  return row ? { address: row.address, nickname: row.nickname, bio: row.bio } : undefined;
}
