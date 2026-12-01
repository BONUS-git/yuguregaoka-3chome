// 期限切れの登録のテストの補助（YGO-092）。トークンの値は randomBytes で実行時に作り、ファイルに書かない。
import { randomBytes } from 'node:crypto';
import type pg from 'pg';

/** 住所の今の住民の ID。いなければ undefined。 */
export async function residentAt(db: pg.Pool, address: string): Promise<string | undefined> {
  const r = await db.query<{ resident_id: string }>(
    `SELECT t.resident_id FROM tenancies t JOIN addresses a ON a.id = t.address_id
     WHERE a.address_text = $1 AND t.is_current`,
    [address],
  );
  return r.rows[0]?.resident_id;
}

/** 確認のトークンの行を 1 つ直接入れる（登録の経路はまだ入れない、YGO-094）。 */
export async function insertVerificationToken(db: pg.Pool, residentId: string, now: Date): Promise<void> {
  await db.query(
    `INSERT INTO auth_tokens (token_hash, resident_id, purpose, created_at, expires_at)
     VALUES ($1, $2, 'email_verification', $3, $4)`,
    [randomBytes(32), residentId, now, new Date(now.getTime() + 24 * 60 * 60 * 1000)],
  );
}

/** 住民の 5 表の行数（期限切れの登録の削除が消す表）。 */
export async function rowsOfResident(
  db: pg.Pool,
  residentId: string,
): Promise<{ residents: number; credentials: number; tenancies: number; addresses: number; auth_tokens: number }> {
  const r = await db.query<{ residents: number; credentials: number; tenancies: number; addresses: number; auth_tokens: number }>(
    `SELECT
       (SELECT count(*)::int FROM residents WHERE id = $1) AS residents,
       (SELECT count(*)::int FROM credentials WHERE resident_id = $1) AS credentials,
       (SELECT count(*)::int FROM tenancies WHERE resident_id = $1) AS tenancies,
       (SELECT count(*)::int FROM addresses a WHERE EXISTS
          (SELECT 1 FROM tenancies t WHERE t.address_id = a.id AND t.resident_id = $1)) AS addresses,
       (SELECT count(*)::int FROM auth_tokens WHERE resident_id = $1) AS auth_tokens`,
    [residentId],
  );
  return r.rows[0]!;
}

/** 住所に addresses の行があるか。 */
export async function hasAddressRow(db: pg.Pool, address: string): Promise<boolean> {
  const r = await db.query('SELECT 1 FROM addresses WHERE address_text = $1', [address]);
  return r.rows.length > 0;
}

/** public スキーマのすべての表の行数（どの表も増えていないことを確かめる。erasure_log があればそれも数える）。 */
export async function countAllPublicTables(db: pg.Pool): Promise<Record<string, number>> {
  const t = await db.query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  const out: Record<string, number> = {};
  for (const { table_name } of t.rows) {
    const ident = `"${table_name.replaceAll('"', '""')}"`;
    const c = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM public.${ident}`);
    out[table_name] = c.rows[0]!.n;
  }
  return out;
}
