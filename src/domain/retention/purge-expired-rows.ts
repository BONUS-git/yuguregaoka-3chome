// J14 `retention.purge` の `rate_limit_buckets` と期限切れの `auth_tokens` の削除（YGO-125、async.md §4 J14、
// ADR-0102 の D4・D6、ADR-0091 の D14、ADR-0112）。
// - 時刻は呼び出し側（J14）が始めに時計から 1 回だけ読んだ値を now で渡す。DB の now() は使わない（ADR-0112）。
// - rate_limit_buckets: `window_start < now − 1 日`（いちばん長い窓が 1 日、ADR-0088）。
//   auth_tokens: `expires_at < now`。使った行も期限まで残す。ちょうど境目の行は残す。
// - 消し方は 2 つとも同じ [assumed]: 1,000 件ずつ引き、引いた行を、条件を WHERE に入れ直した DELETE 1 文で消す
//   （引いたあとに条件から外れた行は消さない）。その文が失敗したら、引いた行を 1 行ずつ同じ条件で消す。
//   消せない行は飛ばし、同じ回の残りの問い合わせから除いて続ける（YGO-142 と同じ考え方）。飛ばした行ごとに
//   `alert=retention_purge_skipped table=<表> error=<例外の名前>` を 1 行ログに書く。行の値（key・ID）と
//   例外のメッセージ（値を含みうる）は書かない [assumed]。飛ばした行は次の回にもう一度試す。
// - 行を引く問い合わせの失敗は投げて、ジョブの失敗と async.md §5 の再試行にする [assumed]。
// - erasure_log には書かない（ADR-0091 の D6）。
import type pg from 'pg';

/** 1 回の問い合わせで引く行の数（async.md §4 J14 の 1,000 件ずつ）。 */
export const PURGE_BATCH_SIZE = 1000;

/** rate_limit_buckets を残す長さ（いちばん長い窓の 1 日、ADR-0102 の D4）。 */
export const RATE_LIMIT_BUCKET_RETENTION_MS = 24 * 60 * 60 * 1000;

export interface PurgeCounts {
  purged: number;
  skipped: number;
}

type Db = pg.Pool | pg.ClientBase;

interface BatchPurge<R> {
  table: string;
  /** 条件に当たる行を、多くて limit 件引く。exclude は同じ回で消せなかった行。 */
  find(db: Db, exclude: readonly R[], limit: number): Promise<R[]>;
  /** 引いた行を、条件を入れ直した DELETE 1 文で消し、消した数を返す。 */
  deleteMany(db: Db, rows: readonly R[]): Promise<number>;
  /** 1 行を同じ条件で消し、消した数を返す。 */
  deleteOne(db: Db, row: R): Promise<number>;
}

function logSkipped(table: string, e: unknown): void {
  // 例外のメッセージ（値を含みうる）は書かず、名前だけを書く。
  console.error(`alert=retention_purge_skipped table=${table} error=${e instanceof Error ? e.name : 'Error'}`);
}

async function purgeInBatches<R>(db: Db, spec: BatchPurge<R>, batchSize: number): Promise<PurgeCounts> {
  let purged = 0;
  const skipped: R[] = [];
  for (;;) {
    const rows = await spec.find(db, skipped, batchSize);
    if (rows.length === 0) break;
    try {
      purged += await spec.deleteMany(db, rows);
    } catch {
      // 1 文が戻ったので、1 行ずつ消して、消せない行だけを飛ばす。
      for (const row of rows) {
        try {
          purged += await spec.deleteOne(db, row);
        } catch (e) {
          skipped.push(row);
          logSkipped(spec.table, e);
        }
      }
    }
    // 引いた行は、消したか・飛ばして除いたか・その間に条件から外れたので、次の問い合わせには出ない。
    if (rows.length < batchSize) break;
  }
  return { purged, skipped: skipped.length };
}

/** rate_limit_buckets の行を消すとみなす window_start の上限（これより前なら消す）。 */
export function rateLimitBucketCutoff(now: Date): Date {
  return new Date(now.getTime() - RATE_LIMIT_BUCKET_RETENTION_MS);
}

interface BucketRow {
  key: Buffer;
  window_start: Date;
}

/** `window_start < now − 1 日` の rate_limit_buckets の行を消す（ADR-0102 の D4）。 */
export function purgeOldRateLimitBuckets(db: Db, now: Date, batchSize = PURGE_BATCH_SIZE): Promise<PurgeCounts> {
  const cutoff = rateLimitBucketCutoff(now);
  return purgeInBatches<BucketRow>(
    db,
    {
      table: 'rate_limit_buckets',
      async find(c, exclude, limit) {
        const r = await c.query<BucketRow>(
          `SELECT b.key, b.window_start FROM rate_limit_buckets b
           WHERE b.window_start < $1
             AND NOT EXISTS (SELECT 1 FROM unnest($2::bytea[], $3::timestamptz[]) AS s(k, w)
                             WHERE s.k = b.key AND s.w = b.window_start)
           ORDER BY b.window_start, b.key LIMIT $4`,
          [cutoff, exclude.map((x) => x.key), exclude.map((x) => x.window_start), limit],
        );
        return r.rows;
      },
      async deleteMany(c, rows) {
        const r = await c.query(
          `DELETE FROM rate_limit_buckets b
           USING unnest($1::bytea[], $2::timestamptz[]) AS s(k, w)
           WHERE b.key = s.k AND b.window_start = s.w AND b.window_start < $3`,
          [rows.map((x) => x.key), rows.map((x) => x.window_start), cutoff],
        );
        return r.rowCount ?? 0;
      },
      async deleteOne(c, row) {
        const r = await c.query(
          'DELETE FROM rate_limit_buckets WHERE key = $1 AND window_start = $2 AND window_start < $3',
          [row.key, row.window_start, cutoff],
        );
        return r.rowCount ?? 0;
      },
    },
    batchSize,
  );
}

/** `expires_at < now` の auth_tokens の行を消す（ADR-0102 の D6）。残った mail_token_*・old_email_* も行と一緒に消える。 */
export function purgeExpiredAuthTokens(db: Db, now: Date, batchSize = PURGE_BATCH_SIZE): Promise<PurgeCounts> {
  return purgeInBatches<string>(
    db,
    {
      table: 'auth_tokens',
      async find(c, exclude, limit) {
        const r = await c.query<{ id: string }>(
          `SELECT id FROM auth_tokens
           WHERE expires_at < $1 AND NOT (id = ANY($2::uuid[]))
           ORDER BY expires_at, id LIMIT $3`,
          [now, exclude, limit],
        );
        return r.rows.map((x) => x.id);
      },
      async deleteMany(c, ids) {
        const r = await c.query('DELETE FROM auth_tokens WHERE id = ANY($1::uuid[]) AND expires_at < $2', [ids, now]);
        return r.rowCount ?? 0;
      },
      async deleteOne(c, id) {
        const r = await c.query('DELETE FROM auth_tokens WHERE id = $1 AND expires_at < $2', [id, now]);
        return r.rowCount ?? 0;
      },
    },
    batchSize,
  );
}
