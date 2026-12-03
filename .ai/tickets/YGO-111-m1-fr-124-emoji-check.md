# YGO-111 M1 FR-124 絵文字の判定と入力の検査
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-124 の TC-060・TC-061 を受け持つ（YGO-105、R-080）。
絵文字の判定の関数を作り、ニックネームと自己紹介に絵文字があれば 400 にして何も変えない。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-110（`PATCH /api/v1/me` のニックネームと自己紹介）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。
- 依存を足さない。判定は Unicode のプロパティの正規表現（`\p{Emoji_Presentation}` ほか）で書く `[assumed]`。

## 範囲
- 対象: FR-124（TC-060 単体・TC-061 API）。
- 判定の関数: Emoji_Presentation・U+FE0F・U+20E3・Emoji_Modifier・Regional_Indicator のどれかを含めば絵文字とする。顔文字と、U+FE0F なしの ★・♪・♥・☀・☎・✉・©・®・™ は通す。
- `PATCH /api/v1/me` の `nickname`・`bio` に絵文字があれば 400 `validation_failed` で、同じ要求のほかの項目も変わらない。顔文字と ★ は 200。
  登録（`POST /api/v1/registrations`）は `nickname` を受け取らない（api.md §7 F-02）ので、絵文字の検査はない。
- 確かめる順は api.md §2.4・security.md §5.2 のとおり、認証の 401 → 流量の制限の 429（本文を読む前、security.md §3.5）→ 形と絵文字の 400。

## 直さないところ
- 入力欄で絵文字を残さない部品（TC-062）: YGO-136。
- 手紙・掲示板の本文の絵文字: M1 の TC になく、その FR の M のチケットで。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-111 M1 FR-124 絵文字の判定と入力の検査`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-110 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-060`・`TC-061` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
5. セッションがない・壊れた Cookie は本文が絵文字でも 401、同じ住民の 301 回目は絵文字の要求でも 429 で、どちらも何も変えないことを TC-061 で確かめる（security.md §3.5・§5.2、api.md §7 F-02）。
