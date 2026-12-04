// J14 `retention.purge`（async.md §4 J14、YGO-092・YGO-142）。M1 の範囲は、メールの確認が済まない登録の期限切れ（ADR-0087 の D4）。
// 時刻はジョブの始めに時計から 1 回だけ読み（ADR-0112）、1,000 件ずつ引いて、登録ごとに 1 つのトランザクションで消す。
// 1 件を消せないときは、その登録だけを戻して飛ばし、同じ回の残りの問い合わせから除いて続ける。ジョブは成功で終わり、
// 出力に { purged, skipped }（数だけ）を書く。飛ばした登録ごとに、J18 の mail_failed と同じ形のログの行
// `alert=retention_purge_skipped resident_id=<id> error=<例外の名前>` を 1 行書く（どの行かを運用者が突き止めるため）。
// 例外のメッセージ（値を含みうる）と住所は書かない [assumed]。飛ばした登録は次の回にもう一度試す [assumed]。
// 接続が取れない・期限切れの登録を引く問い合わせの失敗は投げて、ジョブの失敗と async.md §5 の再試行にする [assumed]。
// rate_limit_buckets と期限切れの auth_tokens の削除は YGO-125、ほかの表の保持期間はその表を作る M のチケットが足す。
import {
  EXPIRED_BATCH_SIZE,
  findExpiredUnverifiedResidents,
  purgeExpiredUnverifiedRegistrations,
} from '../../domain/registrations/expired.js';
import type { JobHandler } from '../../job.js';
import type { JobPayloads } from '../runner.js';

export const retentionPurge: JobHandler<JobPayloads['retention.purge']> = async (_payload, deps) => {
  const now = deps.clock.now();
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
};
