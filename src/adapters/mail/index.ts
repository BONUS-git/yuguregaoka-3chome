// メールのアダプタの選択（YGO-083、ADR-0033・environment.md §3.3・§8.1）。
// worker の入口（YGO-084）は createMailAdapter(loadWorkerConfig().mailAdapter) で選ぶ。
import type { MailAdapterName } from '../../config.js';
import { MockMailAdapter } from './mock.js';
import type { MailAdapter } from './types.js';

export { MockMailAdapter } from './mock.js';
export type { MailAdapter, MailMessage } from './types.js';

export function createMailAdapter(name: MailAdapterName): MailAdapter {
  switch (name) {
    case 'mock':
      return new MockMailAdapter();
    case 'smtp_local':
      throw new Error('MAIL_ADAPTER=smtp_local のアダプタはまだない（ADR-0033 の D3。M1 は mock を使う）');
    default: {
      const unreachable: never = name;
      throw new Error(`MAIL_ADAPTER の値 "${String(unreachable)}" は受け付けない`);
    }
  }
}
