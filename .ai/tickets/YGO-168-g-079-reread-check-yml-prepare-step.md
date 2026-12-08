# YGO-168 G-079 秘書の check.yml が満たす形と読み直す人と時機を書いて閉じる
状態: done
M: M1
種類: 指摘の対応

## 目的
`.ai/gaps.md` の G-079 を閉じる。CI の定義（`.github/workflows/check.yml`）は秘書の持ち物で、秘書が入れる（ADR-0109・ADR-0118 の D2 を引き継ぐ ADR-0119 の D2）。ジョブは `.github/` を書かない・変えない（CLAUDE.md・NFR-091）。
前の変更（20261207-c89ee8）は範囲の外で終わった。ADR-0118 の D4 がこのチケットに `check.yml` を待って読むことを求め、`check.yml` がないまま範囲を満たすには `.github/` にファイルを足すことになるため。
このチケットは、ADR-0118 を ADR-0119 で丸ごと置き換え（D4 だけを変える）、`check.yml` が満たす形を、ファイルを読めば確かめられる項目として `.ai/environment.md` §5 に書き、`check.yml` がまだないことを日付つきの事実として書き、読み直す人と時機を書いて、G-079 を閉じる。作るものは `.ai/` の中の文書だけ。

## 依存
- 前に要るチケット: —
- 待つもの: なし。`check.yml` を待たず、読まない（ADR-0119 の D4）。

## 範囲
- ADR-0119 を作る（題は「CI の定義の担い手と check.yml の段の確かめ方」、状態は採用）。D1〜D12 は ADR-0118 と同じ番号で引き継ぎ、D4 と D4 を指す D5 の 1 文を変え、D6・D7 に D4 の基準（確かめた日付を付けて今記録できる事実は、ジョブが作るものに数えない）を書き足す。`.ai/gaps.md` の冒頭の段落の D6 の例も同じ形にする。ADR-0118 の 3 行目を `- 状態: 置き換え（→ 0119）` にし、`.ai/adr/README.md` と `.ai/INDEX.md` の ADR の行をそろえる。
- `.ai/environment.md` §5 に、`check.yml` が満たす 4 項目（push のたびに動く・取り出したあとに `sh scripts/prepare.sh` の行・その後ろに `sh scripts/check.sh` の行・どちらも失敗を握りつぶさない `[assumed]`）と、確かめた事実（2026-12-08 に `.github/` のディレクトリがない）と、読み直す人（秘書）と時機（`check.yml` を入れるときと M1 の達成の確認のとき）を書く。
- `.ai/gaps.md` の冒頭の ADR の参照を ADR-0119 に直し、G-079 の行を閉じる（理由の列は「残りはない」で終わり、出どころの列に `（YGO-168）`）。
- `.ai/roadmap.md` §4 の取り下げたチケットの表の前の「M1 の達成の確認」の段落に、秘書が確かめるもの（CI が緑・`environment.md` §5 の 4 項目）を、ジョブが確かめるものと分けて書き、§5 と ADR-0119 の D4 からそこを指す。
- 準備書 `.ai/deploy/readiness.md` §4 の G-079 の箇条、`.ai/roadmap.md` §4 の YGO-168 の行と依存の順の段落、`.ai/INDEX.md` の環境の行と取り下げたチケットの行、`.ai/open-questions.md` の ADR の参照を、ADR-0119 と §5 にそろえる。
- `.ai/retros.md` に、このチケットの前の変更が範囲の外で終わったことの節を足す。

## 直さないところ
- `.github/`（作らない・変えない・このチケットでは読まない）・`scripts/`・`standards/`・`.ai/status.md`・`.ai/triage.md`・`.ai/mvp.md`。
- 経緯の文書: done のチケット・閉じた gaps の行の中の古い ADR の参照・見直し・振り返りの前の節・`roadmap.md` の取り下げたチケットの表。
- `check.yml` の中身の確かめ: 秘書が `check.yml` を入れるときと M1 の達成の確認のときに行う（ADR-0119 の D4）。このチケットの受け入れ確認には入れない。

## 受け入れ確認
どれも `.ai/` の中のファイルを読んで判定する（ADR-0119 の D4）。
1. このチケットの 1〜4 行目が `# YGO-168 G-079 秘書の check.yml が満たす形と読み直す人と時機を書いて閉じる`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. `.ai/adr/0119-ci-definition-owner-and-ci-green-check.md` があり、3 行目が `- 状態: 採用` で、D1〜D12 があり、D4 が「ジョブは `check.yml` を待たず読まない」「4 項目を `environment.md` §5 に書く」「読み直すのは秘書で、時機は `check.yml` を入れるときと M1 の達成の確認のとき」を書く。D6・D7 が「確かめた日付を付けて今記録できる事実は、ジョブが作るものに数えない」を書き、`.ai/gaps.md` の冒頭の段落も同じ基準を書く（D4 と D6・D7 の基準が食い違わない）。
3. `.ai/adr/0118-ci-definition-owner-and-check-yml-reread.md` の 3 行目が `- 状態: 置き換え（→ 0119）` で、`.ai/adr/README.md` と `.ai/INDEX.md` の 0118 と 0119 の行がそれぞれの状態と合う。
4. CI の定義の担い手が秘書であること（ADR-0119 の D2）と、ジョブが `.github/` を書かないことが、`.ai/environment.md` §5 にある。
5. `.ai/environment.md` §5 に、`check.yml` が満たす 4 項目（push のたびに動く・取り出したあとに `sh scripts/prepare.sh` の行がある・その後ろに `sh scripts/check.sh` の行がある・どちらも失敗を握りつぶさない）が番号つきで並ぶ。
6. `.ai/environment.md` §5 に、`check.yml` がまだないことが確かめた日付（2026-12-08）つきの事実として書かれ、読み直す人（秘書）と時機（`check.yml` を入れるときと M1 の達成の確認のとき）が書かれている。§5 に「YGO-168 がそれを読み」の文がない。
7. `.ai/gaps.md` の G-079 の行の理由の列が「残りはない」で終わり、出どころの列に `（YGO-168）` がある。冒頭の段落の ADR の参照が ADR-0119 で、新しい gaps の行・OQ・`[外待ち]` の行を足していない。
8. 準備書 `.ai/deploy/readiness.md` §4 の G-079 の箇条が `G-079: 閉じた（YGO-168）。` で始まり、「YGO-168 がそれを読み」の文がない。
9. `.ai/roadmap.md` §4 の YGO-168 の行が「`check.yml` を待たない」と書き、依存の順の段落の CI が緑になる時機の文が `environment.md` §5 と ADR-0119 の D4 を指し、「入ったあとで YGO-168 が読み直す」の文がない。取り下げたチケットの表の前の「M1 の達成の確認」の段落に、秘書が確かめるものとして「CI が緑であること」と「`check.yml` が `environment.md` §5 の 4 項目を満たすこと」があり、ジョブが確かめるものと分けて書かれ、`environment.md` §5 と ADR-0119 の D4 がその段落を指す。
10. `.ai/environment.md`・`.ai/deploy/readiness.md`・`.ai/roadmap.md`・`.ai/INDEX.md`・`.ai/open-questions.md` に `ADR-0118` の参照がない（`grep -n "ADR-0118"` が 0 件）。`.ai/INDEX.md` の環境の行に「読み直して閉じるチケット（YGO-168）」の文がない。
11. `.ai/retros.md` に、YGO-168 の前の変更が範囲の外で終わったことの節（問題・根本原因・気づけなかった理由・再発防止）がある。
12. 変更したファイルに `.github/`・`scripts/`・`standards/`・`.ai/status.md`・`.ai/mvp.md`・YGO-159・YGO-171・YGO-172 のチケットが入っておらず、`sh scripts/check.sh` が通る。

## 変更の説明
ADR-0118 を ADR-0119 で置き換え（D4: ジョブは `check.yml` を待たず読まない）、`environment.md` §5 に `check.yml` が満たす 4 項目・2026-12-08 に `check.yml` がない事実・読み直す人（秘書）と時機を書き、G-079 を閉じた。D6・D7 と gaps の冒頭に D4 の基準（日付つきで今記録できる事実はジョブが作るものに数えない）を書き足し、roadmap §4 の M1 の達成の確認に秘書が CI の緑と 4 項目を確かめることを書いた。準備書・roadmap・INDEX・open-questions・gaps の冒頭を ADR-0119 にそろえ、振り返りを足した。
