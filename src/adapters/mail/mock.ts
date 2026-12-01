// モックのメールのアダプタ（MAIL_ADAPTER=mock、ADR-0033・environment.md §3.3、YGO-083）。
// 外へは接続せず、送った文面をメモリーに記録する。テストは sent で記録を読む。
// ネットワークのモジュールを import しない。ログも書かない（宛先と本文を残さない）。
import type { MailAdapter, MailMessage } from './types.js';

export class MockMailAdapter implements MailAdapter {
  readonly #sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    // 受け取った値を写して凍らせる。あとで呼び出し側が元のオブジェクトを変えても、記録は変わらない。
    this.#sent.push(Object.freeze({ to: message.to, subject: message.subject, text: message.text }));
    return Promise.resolve();
  }

  // 送った順の記録の写し。写しの配列を変えても記録は変わらない。
  get sent(): readonly MailMessage[] {
    return [...this.#sent];
  }

  clear(): void {
    this.#sent.length = 0;
  }
}
