// FR-115 入居の一覧（ADR-0084 の D10・D13〜D15、api.md §7 F-19、db.md §2 addresses）。
// 街のすべての住所（住所のプールの静的な定義）を番・号の数の順に並べ、住所と occupied だけを返す。
// occupied は addresses.status が active・dormant なら true、行のない住所と vacant_* は false（状態の種類は返さない）。
// 要求のたびに DB を 1 回だけ読み、キャッシュしない（ADR-0084 の D14）。件数・登録の順は返さない（ADR-0014）。
// プールの外の住所の行（MVP では起きない）は無視する [assumed]。
import type pg from 'pg';
import { ADDRESS_POOL } from './pool.js';

type Queryable = Pick<pg.Pool, 'query'>;

export interface OccupancyHouse {
  address: string;
  occupied: boolean;
}

export async function listOccupancy(db: Queryable): Promise<OccupancyHouse[]> {
  const r = await db.query<{ address_text: string; occupied: boolean }>(
    `SELECT address_text, status IN ('active', 'dormant') AS occupied FROM addresses`,
  );
  const occupied = new Set(r.rows.filter((x) => x.occupied).map((x) => x.address_text));
  return ADDRESS_POOL.map((address) => ({ address, occupied: occupied.has(address) }));
}
