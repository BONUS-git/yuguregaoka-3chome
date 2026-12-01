# YGO-122 M1 FR-092 使用中のメールアドレスでの登録
状態: open
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-092 の TC-027 を受け持つ（YGO-105、R-080）。
使用中のメールアドレスでの登録を新しい登録と同じ 201 と同じ本文にし、行を作らず、持ち主に J18 `registration_attempt_notice` を 1 つだけ積む（`api.md` §7 F-02、ADR-0102 の D8）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-094（登録の受け付け。J18 を積む口）
  - YGO-096（J18 の確認のメール。`kind` の分け方）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-092（TC-027 API）。
- 確認済みのアドレスと、24 時間の中の未確認のアドレスの両方で、新しい登録と同じ 201 と同じ本文。行を作らず、選んだ住所は `occupied: false` のまま。`jobs` の J18 は `registration_attempt_notice`（ペイロード `{kind, resident_id}`）が 1 つだけ。
- 行のある住所と組み合わせると 409 が先に出る。期限切れの登録のアドレスなら新しい登録になる。
- J18 の worker 側で `registration_attempt_notice` の文面（リンクなし）を送ること。

## 直さないところ
- J18 の行の確かめのすべて（TC-028）: YGO-123。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-122 M1 FR-092 使用中のメールアドレスでの登録`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-094・YGO-096 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-027` を含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
