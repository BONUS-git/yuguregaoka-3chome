// M1 のジョブのハンドラ（async.md §5）。worker の入口とテストが createJobRunner・buildWorker に渡す。
// J14 `retention.purge` は YGO-092、J18 `mail.send`（M1 は email_verification だけ）は YGO-096。
import type { JobHandlers } from '../runner.js';
import { mailSend } from './mail-send.js';
import { retentionPurge } from './retention-purge.js';

export const M1_HANDLERS: JobHandlers = {
  'retention.purge': retentionPurge,
  'mail.send': mailSend,
};
