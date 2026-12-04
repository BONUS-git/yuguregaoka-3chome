// J14 `retention.purge`（async.md §4 J14、YGO-092・YGO-142・YGO-125）。M1 の範囲は 3 つの対象:
// 1. メールの確認が済まない登録の期限切れ（ADR-0087 の D4、YGO-092）。
// 2. `window_start < 時計の時刻 − 1 日` の `rate_limit_buckets`（ADR-0102 の D4、YGO-125）。
// 3. `expires_at < 時計の時刻` の `auth_tokens`（ADR-0102 の D6、YGO-125）。
// 時刻はジョブの始めに時計から 1 回だけ読み、3 つの対象に同じ値を使う（ADR-0112）。消す順は 1 → 2 → 3 [assumed]
// （1 が登録ごとにその登録のトークンも消すので、3 は残りの期限切れのトークンだけを消す）。
// 登録: 1,000 件ずつ引いて、登録ごとに 1 つのトランザクションで消す。1 件を消せないときは、その登録だけを戻して飛ばし、
// 同じ回の残りの問い合わせから除いて続ける。飛ばした登録ごとに、J18 の mail_failed と同じ形のログの行
// `alert=retention_purge_skipped resident_id=<id> error=<例外の名前>` を 1 行書く（どの行かを運用者が突き止めるため）。
// 例外のメッセージ（値を含みうる）と住所は書かない [assumed]。飛ばした登録は次の回にもう一度試す [assumed]。
// 2 と 3 の消し方と飛ばし方は domain/retention/purge-expired-rows.ts（ログの行は `table=<表>` と例外の名前だけ）。
// ジョブは成功で終わり、出力に数だけを書く:
//   { purged, skipped }（登録）・{ rate_limit_buckets_purged, rate_limit_buckets_skipped }・
//   { auth_tokens_purged, auth_tokens_skipped }。
// 接続が取れない・消す行を引く問い合わせの失敗は投げて、ジョブの失敗と async.md §5 の再試行にする [assumed]。
// ほかの表の保持期間はその表を作る M のチケットが足す。
import {
  EXPIRED_BATCH_SIZE,
  findExpiredUnverifiedResidents,
  purgeExpiredUnverifiedRegistrations,
} from '../../domain/registrations/expired.js';
import { purgeExpiredAuthTokens, purgeOldRateLimitBuckets } from '../../domain/retention/purge-expired-rows.js';
import type { JobDeps, JobHandler } from '../../job.js';
import type { JobPayloads } from '../runner.js';

async function purgeRegistrations(deps: JobDeps, now: Date): Promise<{ purged: number; skipped: number }> {
  let purged = 0;
  const skippedIds: string[] = [];
  for (;;) {
    const ids = await findExpiredUnverifiedResidents(deps.db, now, EXPIRED_BATCH_SIZE, skippedIds);
    if (ids.length === 0) break;
    for (const residentId of ids) {
      const client = await deps.db.connect();
      let broken = false;
      try {
        await client.query('BEGIN');
        purged += await purgeExpiredUnverifiedRegistrations(client, now, { residentId });
        await client.query('COMMIT');
      } catch (e) {
        // 例外のメッセージ（値を含みうる）は書かず、名前だけを書く。
        skippedIds.push(residentId);
        console.error(
          `alert=retention_purge_skipped resident_id=${residentId} error=${e instanceof Error ? e.name : 'Error'}`,
        );
        await client.query('ROLLBACK').catch(() => {
          broken = true;
        });
      } finally {
        // 戻せなかった接続はプールに戻さず捨てる。
        client.release(broken);
      }
    }
    // 引いた登録は、消したか・飛ばして除いたか・その間に確認が済んで条件から外れたので、次の問い合わせには出ない。
    if (ids.length < EXPIRED_BATCH_SIZE) break;
  }
  return { purged, skipped: skippedIds.length };
}

export const retentionPurge: JobHandler<JobPayloads['retention.purge']> = async (_payload, deps) => {
  const now = deps.clock.now();
  const registrations = await purgeRegistrations(deps, now);
  const buckets = await purgeOldRateLimitBuckets(deps.db, now);
  const tokens = await purgeExpiredAuthTokens(deps.db, now);
  return {
    purged: registrations.purged,
    skipped: registrations.skipped,
    rate_limit_buckets_purged: buckets.purged,
    rate_limit_buckets_skipped: buckets.skipped,
    auth_tokens_purged: tokens.purged,
    auth_tokens_skipped: tokens.skipped,
  };
};
