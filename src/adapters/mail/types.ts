// メールのアダプタの口（YGO-083、async.md §4 J18 の送り先・ADR-0033）[assumed]。
// J18 mail.send は宛先・件名・本文を渡して送る。本文は平文だけ [assumed]。
// 宛先と本文は個人の情報なので、アダプタはログや例外のメッセージに書かない（security.md §2.5）。

export interface MailMessage {
  readonly to: string;
  readonly subject: string;
  readonly text: string;
}

export interface MailAdapter {
  send(message: MailMessage): Promise<void>;
}
