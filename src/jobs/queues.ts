// M1 のジョブのキューの定義（YGO-081、async.md §5）。import を持たないデータだけのファイルにする。
// scripts/queue-install.mjs が Node.js の型の除去で直接読むため、enum と namespace は使わない [assumed]。

// pg-boss のスキーマ（pg-boss の既定）。db.md の論理の名前 jobs の実体は pgboss.job と pgboss.queue。
export const QUEUE_SCHEMA = 'pgboss';

export interface QueueSettings {
  // 同じ singletonKey のジョブを created・retry・active の状態ごとに 1 つまでにする（async.md §5）[assumed]。
  policy: 'stately';
  retryLimit: number;
  retryBackoff: boolean;
  retryDelay?: number;
  expireInSeconds: number;
}

// async.md §5 の J14 と J18 の行。M1 より後のジョブは、使う M のチケットが足す。
export const M1_QUEUES: { readonly 'retention.purge': QueueSettings; readonly 'mail.send': QueueSettings } = {
  'retention.purge': { policy: 'stately', retryLimit: 3, retryBackoff: true, expireInSeconds: 7200 },
  'mail.send': { policy: 'stately', retryLimit: 5, retryBackoff: true, retryDelay: 30, expireInSeconds: 300 },
};

export type M1QueueName = keyof typeof M1_QUEUES;
