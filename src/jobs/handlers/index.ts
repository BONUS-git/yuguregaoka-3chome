// M1 のジョブのハンドラ（async.md §5）。worker の入口とテストが createJobRunner・buildWorker に渡す。
// J18 `mail.send` は YGO-096 が足す。
import type { JobHandlers } from '../runner.js';
import { retentionPurge } from './retention-purge.js';

export const M1_HANDLERS: JobHandlers = {
  'retention.purge': retentionPurge,
};
