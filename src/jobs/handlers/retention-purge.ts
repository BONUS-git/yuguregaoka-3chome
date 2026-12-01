// J14 `retention.purge`（async.md §4 J14、YGO-092）。M1 の範囲は、メールの確認が済まない登録の期限切れ（ADR-0087 の D4）。
// 時刻はジョブの始めに時計から 1 回だけ読み（ADR-0112）、1,000 件ずつ引いて、登録ごとに 1 つのトランザクションで消す。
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
  for (;;) {
    const ids = await findExpiredUnverifiedResidents(deps.db, now, EXPIRED_BATCH_SIZE);
    if (ids.length === 0) return;
    for (const residentId of ids) {
      const client = await deps.db.connect();
      try {
        await client.query('BEGIN');
        await purgeExpiredUnverifiedRegistrations(client, now, { residentId });
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw e;
      } finally {
        client.release();
      }
    }
    // 引いた登録は消したか、その間に確認が済んで条件から外れたので、次の問い合わせには出ない。
    if (ids.length < EXPIRED_BATCH_SIZE) return;
  }
};
