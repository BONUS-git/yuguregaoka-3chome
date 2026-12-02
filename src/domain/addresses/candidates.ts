// FR-010 住所の候補（ADR-0082 の D3、api.md §7 F-01）。MVP ではプールのうち addresses に行のない
// （使われたことのない）住所だけを返す。行のある住所は状態を問わず除くので、空き家（vacant_*）も出ない
// （FR-007、ADR-0062 の D3）。状態の条件は足さない。空き家を候補に戻すのは段階 3 の S3-1。
import { randomInt } from 'node:crypto';
import type pg from 'pg';
import { ADDRESS_POOL } from './pool.js';

/** 返す候補の数 [assumed]（api.md §7 F-01）。使われたことのない住所がこれより少なければ、あるだけ返す。 */
export const CANDIDATE_COUNT = 5;

type Queryable = Pick<pg.Pool, 'query'>;

/** 使われたことのない住所から、重複なく無作為に選ぶ。 */
export async function pickCandidates(db: Queryable, count: number = CANDIDATE_COUNT): Promise<string[]> {
  const r = await db.query<{ address_text: string }>('SELECT address_text FROM addresses');
  const used = new Set(r.rows.map((x) => x.address_text));
  const unused = ADDRESS_POOL.filter((a) => !used.has(a));
  // 前から count 個だけフィッシャー–イェーツで混ぜる。
  const n = Math.min(count, unused.length);
  for (let i = 0; i < n; i++) {
    const j = i + randomInt(unused.length - i);
    [unused[i], unused[j]] = [unused[j]!, unused[i]!];
  }
  return unused.slice(0, n);
}
