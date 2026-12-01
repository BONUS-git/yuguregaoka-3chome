# YGO-110 M1 FR-008・FR-009 プロフィールとニックネーム
状態: open
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-008（プロフィール）の TC-009〜TC-011 と FR-009（ニックネーム）の TC-012 を受け持つ（YGO-105、R-080）。
プロフィールの項目を `address`・`nickname`・`bio` に限り、存在を明かさない 404 と取得の流量の制限を持つ `GET /api/v1/profiles/{address}` と、`PATCH /api/v1/me` のニックネームと自己紹介を作る（`api.md` §7 F-02、`security.md` §4.2 のプロフィール）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-093（流量の制限の部品。TC-011 の 1 時間 60 回）
  - YGO-098（確認まで済ませた登録と `GET /api/v1/me`）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- 対象: FR-008（TC-009・TC-010・TC-011）、FR-009（TC-012）。
- `GET /api/v1/profiles/{address}`: 項目は `address`・`nickname`・`bio` だけ。空き家・行のない住所・存在しない住所はどれも同じ本文の 404、セッションがなければ 401。住民ごとに 1 時間 60 回まで通り、61 回目は 429（本文に残りの数がなく、`Retry-After` もない）。
- `PATCH /api/v1/me`: `nickname`・`bio` を変える。`nickname` は `null` に戻せる。顔写真の項目はない。
- 登録でニックネームを省けて、プロフィールでは `null` になる（TC-012）。
- 絵文字の検査（FR-124）はこのチケットでは入れない（YGO-111）。

## 直さないところ
- ニックネームと自己紹介の絵文字の 400（TC-060・TC-061）: YGO-111。
- `PATCH /me` の `age`・`birthday` の 400 と、年齢を出さないこと（TC-046・TC-048）: YGO-114。
- `content_rejected` の照合（A-06 の (x)、FR-126）: M1 の TC になく、その FR の M のチケットで。
- 入力欄の部品（TC-062）: YGO-107（R-082）。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-110 M1 FR-008・FR-009 プロフィールとニックネーム`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-093・YGO-098 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-009`・`TC-010`・`TC-011`・`TC-012` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
