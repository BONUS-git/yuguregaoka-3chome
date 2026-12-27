# YGO-191 G-126 TC-109 OQ の種類・状態・決定の根拠の確かめを check.sh の台本にする
状態: open
M: M1
種類: 実装
担当: ジョブ

## 目的
G-126 の REQ-047（不足仕様・矛盾・リスクを見つける。受ける行は NFR-112）の確かめ TC-109 を動かす。各 OQ に種類と状態が 1 つずつあり、決定の OQ に ADR か決定の文があり、同じ論点の OQ が 2 つないことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-109 のとおり、`.ai/open-questions.md` の (1) 種類と状態が 1 つずつあること、(2) 決定の OQ に ADR の番号か決定の文があること、(3) 同じ論点の OQ が 2 つないこと（見分け方は `[assumed]`: 本文の題が同じ）を確かめ、外れたら OQ の番号を出して 0 以外で終わる。
- 今の文書で外れる OQ があれば、同じ変更で直す。新しい要回答は立てない。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_109_….sh` を書き、TC-109 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-109`）。種類のない・状態が 2 つある・根拠のない決定・題が同じ OQ の木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-109（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_109_….sh` が通り、上の範囲の木で結果が分かれる。
2. `.ai/open-questions.md` の各 OQ に種類と状態が 1 つずつあり、決定の OQ に ADR か決定の文があり、同じ論点の OQ が 2 つない。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
