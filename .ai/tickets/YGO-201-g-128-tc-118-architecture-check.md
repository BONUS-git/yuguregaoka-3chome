# YGO-201 G-128 TC-118 アーキテクチャの確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-128 の REQ-082（最初にシステムアーキテクチャを出す。受ける行は NFR-105）の確かめ TC-118 を動かす。`.ai/architecture.md` にコンポーネントの表とプロセスの割り当てがあり、図が地図 `.ai/INDEX.md` に載っていることを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-118 のとおり、(1) コンポーネントの表、(2) プロセスの割り当て、(3) `.ai/diagrams/` の図が地図に載っていることを確かめ、外れたら名前を出して 0 以外で終わる。
- 今のレポジトリで外れる箇所があれば、同じ変更で `architecture.md`・`INDEX.md` を直す。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_118_….sh` を書き、TC-118 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-118`）。表のない木・割り当てのない木・地図にない図の木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-118（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_118_….sh` が通り、上の範囲の木で結果が分かれる。
2. `architecture.md` にコンポーネントの表とプロセスの割り当てがあり、`.ai/diagrams/` の図が地図に載っている。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
