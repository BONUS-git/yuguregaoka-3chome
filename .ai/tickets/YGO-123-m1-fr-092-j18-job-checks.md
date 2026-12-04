# YGO-123 M1 FR-092 J18 のジョブの確かめ
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-092 の TC-028 を受け持つ（YGO-105、R-080）。
`.ai/async.md` §7 の J18 の行の確かめを、M1 で J18 を積むすべての `kind` についてそろえる。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-096（J18 の確認のメール）
  - YGO-120（再設定の依頼の J18）
  - YGO-122（`registration_attempt_notice` の J18 の文面）
  - YGO-141（`registration_attempt_notice` の J18 を積むこと）
  - YGO-124（メールアドレスの変更の J18。TC-028 が確かめる `old_email_*` の NULL は、メールアドレスの変更が作る `[assumed]`）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-092（TC-028 ジョブ）。
- ペイロードの形（`{kind, auth_token_id}`・`{kind, resident_id}`）。トークンとアドレスの文字列がペイロードとログに出ない。
- 送ったあと `mail_token_*`・`old_email_*` が NULL。2 回動かしても送信が増えない。期限切れのトークンには送らない。再試行が尽きると `mail_failed`。要求が巻き戻れば何も残らない。知らせの文面の分け方（`kind` ごと）。
- 前のチケットで足りない振る舞いがあれば J18 の実装を直す。

## 直さないところ
- 確認のメールの完了の流れ（TC-020）: YGO-096・YGO-097（名前の付け直しは YGO-106）。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-123 M1 FR-092 J18 のジョブの確かめ`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-096・YGO-120・YGO-122・YGO-124・YGO-141 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-028` を含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
