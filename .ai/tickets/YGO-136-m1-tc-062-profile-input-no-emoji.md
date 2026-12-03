# YGO-136 M1 TC-062 プロフィールの入力欄に絵文字を残さない
状態: done
M: M1
種類: 基盤構築

## 目的
目標の受け入れ条件 1 を進める。YGO-107（R-082）で切った、FR-124 の部品の TC-062 を受け持つ画面のチケット。
プロフィールの入力欄（ニックネームなど）で、打った・貼った絵文字が値に残らないようにする。

## 依存
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-131（C1 の部品のテストの道具）
  - YGO-110（プロフィールとニックネームの API。入力欄の項目）
  - YGO-111（絵文字の判定。入力欄は同じ判定を使う）
- 全体の順は `.ai/roadmap.md` §4「M1 の FR のチケット」の表のとおり。

## 範囲
- 対象: FR-124 の TC-062（部品）。
- 入力欄の部品は `src/client/` に置く `[assumed]`。テストは `test/test_TC_062_profile_input_no_emoji.test.tsx`。
- 入力欄に絵文字を打っても貼っても値に残らず、顔文字と ★ は残る（判定は YGO-111 のものを使い、クライアントに別の判定を作らない `[assumed]`）。

## 直さないところと理由
- 絵文字の判定と API の入力の検査（TC-060・TC-061）: YGO-111。
- プロフィールの API（TC-009〜TC-012）: YGO-110。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-136 M1 TC-062 プロフィールの入力欄に絵文字を残さない`・`状態: done`・`M: M1`・`種類: 基盤構築`。
2. YGO-131・YGO-110・YGO-111 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-062` を含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。

## 確かめた事実
- 前に要る YGO-131・YGO-110・YGO-111 のチケットの 2 行目は、どれも `状態: done`。
- 入力欄の部品は `src/client/profile/ProfileFields.tsx`（ニックネームと自己紹介）。判定は YGO-111 の `containsEmoji` だけを使い、取り除きの `removeEmoji` を同じ `src/domain/text/emoji.ts` に足した。見える 1 文字（書記素）ごとに `containsEmoji` で確かめて丸ごと落とすので、組み合わせの絵文字の切れ端（U+200D・U+FE0F・U+20E3）が残らない `[assumed]`。IME の変換の途中は値をそのまま持ち、変換が終わったときに取り除く `[assumed]`。
- テスト `test/test_TC_062_profile_input_no_emoji.test.tsx` の 12 件（名前はどれも `TC-062` で始まる）が jsdom で通った。`sh scripts/check.sh` はネットワークなしで終了コード 0・`check: ok`、`test-results/junit.xml` に `skipped`・`failure` はない。
- 依存は足していない（`Intl.Segmenter` は Node とブラウザーに組み込み）。テストの値はどれも偽のもの。
