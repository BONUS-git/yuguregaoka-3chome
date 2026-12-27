# YGO-200 G-128 TC-117 未確定事項の一覧の確かめを check.sh の台本にする
状態: open
M: M1
種類: 実装
担当: ジョブ

## 目的
G-128 の REQ-081（最初に不足仕様・未確定事項の一覧を出す。受ける行は NFR-104）の確かめ TC-117 を動かす。`.ai/open-questions.md` §2 の一覧の表の OQ が、本文の `### OQ-NNN — <題>` の見出しと 1 対 1 に対応することを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-117 のとおり、表の `OQ-NNN` の行と本文の見出しが 1 対 1 に対応すること（表にあって見出しがない・見出しにあって表にない・番号が重なる）を確かめ、外れたら番号を出して 0 以外で終わる。
- 今のレポジトリで外れる箇所があれば、同じ変更で `open-questions.md` を直す。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_117_….sh` を書き、TC-117 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-117`）。見出しのない行の木・表にない見出しの木・番号が重なる木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-117（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_117_….sh` が通り、上の範囲の木で結果が分かれる。
2. `open-questions.md` の一覧の表の OQ がすべて本文の見出しと 1 対 1 に対応している。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
