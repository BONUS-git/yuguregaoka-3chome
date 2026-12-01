# YGO-116 M1 FR-100 セッションの一覧と取り消し
状態: open
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-100 の TC-040・TC-041 を受け持つ（YGO-105、R-080）。
自分のセッションの一覧と、ほかの端末のセッションの取り消し `DELETE /api/v1/sessions/{id}` を作る（`security.md` §4.2 のセッション、ADR-0090 の D3・D4）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-115（セッションの Cookie・期限・ログアウト）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-100（TC-040・TC-041、どれも API）。
- 一覧（経路の名前は `api.md` §7 F-02 のとおり）: 2 端末でログインすると 2 件。項目は `id`・`created_at`・`last_seen_at`・`current` だけで、`id` は Cookie の値とも `token_hash` とも違う。
- 取り消し: 再認証なしでほかの端末のセッションを消せる。ほかの住民の `id` と存在しない `id` は同じ本文の 404。
- `sessions` に IP と端末の情報の列がない（`information_schema` を読む）。

## 直さないところ
- Cookie・期限・再認証・ログアウト（TC-036〜TC-039）: YGO-115。
- 強制ログアウト（運用者の CLI）: M1 の TC になく、その M のチケットで。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-116 M1 FR-100 セッションの一覧と取り消し`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-115 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-040`・`TC-041` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
