# YGO-083 M1 のモックのメールのアダプタ
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
`roadmap.md` §4 の M0 の行の「アダプタ」のうち、M1 の TC が使う「モックのメール」を作る。YGO-074 で切った M0 の部品のチケットの 1 枚。
使う M1 の TC: TC-020（モックのメールのアダプタが受けたトークンで確認を完了する）。

## 依存
- YGO-062（M1 のテストの土台）と YGO-078（`package.json` とロックファイル）の両方が `状態: done` であること。
- YGO-103 は待たない。依存の順: YGO-062 → YGO-075 と YGO-078（並んで進む）→ YGO-082 → **YGO-083（このチケット）**。
  理由: このチケットは DB も表も使わず、メモリーの中で閉じる。YGO-103 は、マスターの承認を待っている YGO-076 を待っており、
  技術の上で YGO-083 が YGO-103 を待つ理由がない。マスターがこのチケットを指示したため、`roadmap.md` §4 と YGO-082・YGO-103 のチケットもそろえた。
- 部品どうしの順: YGO-082 → YGO-083 → YGO-084。このチケットは YGO-082（環境変数の読み込みと `MAIL_ADAPTER` の選択）の `状態: done` だけを待つ。YGO-084 がこのチケットを待つ。

## 範囲
- メールのアダプタの口 `src/adapters/mail/types.ts` `[assumed]`: 宛先・件名・本文（平文）を受け取って送る。J18 が使う（`async.md` §4 J18 の送り先）。
- モックのアダプタ `src/adapters/mail/mock.ts` の `MockMailAdapter`（`MAIL_ADAPTER=mock`、ADR-0033・`environment.md` §3.3）: 外に送らず、送った文面をメモリーに記録し、テストが記録を読める。
- 選択 `src/adapters/mail/index.ts` の `createMailAdapter`: YGO-082 の `MAIL_ADAPTER` の値（`loadWorkerConfig().mailAdapter`）が `mock` のときにこのアダプタを返す。`smtp_local` は失敗させる。
- テスト `test/test_TC_020_mock_mail_adapter.test.ts`: 名前の頭は `TC-020 の前提の単体（YGO-083・TC-020 の達成に数えない）`。部品の単体で、TC-020 の達成は YGO-097 で確かめる。新しい TC は作らない。

## 直さないところと理由
- ローカルの SMTP のアダプタ（`smtp_local`）: M1 の TC が使わないため、使う TC のチケットを切るときに扱う。
- 本番のメール送信サービス: OQ-049（持ち越し）。
- J18 のハンドラの中身（文面・復号・トークンの扱い）: YGO-096。worker の入口: YGO-084。
- 新しい OQ・要回答・ADR は 0 件。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-083 M1 のモックのメールのアダプタ`・`状態: done`・`M: M1`。
2. YGO-062・YGO-078・YGO-082 のチケットの 2 行目が `状態: done` で、依存の節に YGO-103 を待たない理由がある。
3. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` がネットワークなしで `check: ok` で終わる。
4. モックのアダプタが外への接続を開かず、送った文面を記録し、テストからその記録を読める。
5. `MAIL_ADAPTER` が `mock`（既定）のとき、選択がこのアダプタを返す。
6. テストが 4・5 を確かめて `check.sh` から動き、テストとコードに秘密の値に見える文字列の定数がない（値は実行時に作り、メールアドレスは `example.com` だけ）。
