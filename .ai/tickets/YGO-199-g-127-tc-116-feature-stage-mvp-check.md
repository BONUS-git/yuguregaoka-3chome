# YGO-199 G-127 TC-116 機能の段階と MVP の機能の集まりの確かめを check.sh の台本にする
状態: open
M: M1
種類: 実装
担当: ジョブ

## 目的
G-127 の REQ-080（最初に機能一覧と優先順位を出す。受ける行は NFR-103）の確かめ TC-116 を動かす。すべての機能に段階が 1 つあり、MVP の機能が `.ai/roadmap.md` §2 の表と `.ai/mvp.md` で同じことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-116 のとおり、(1) `.ai/features.md` §2 の各機能に段階が 1 つだけあること、(2) MVP の機能の集まりが `.ai/roadmap.md` §2 の MVP の行と `.ai/mvp.md` の MVP の機能の表で同じことを確かめ、外れたら機能の番号を出して 0 以外で終わる。
- 今のレポジトリで外れる箇所があれば、同じ変更で `features.md`・`roadmap.md` を直す。`.ai/mvp.md` の中身は変えない（食い違いが `mvp.md` の側にあるなら、直さず `.ai/gaps.md` に行を足す）。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_116_….sh` を書き、TC-116 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-116`）。段階のない機能の木・段階が 2 つある木・`roadmap.md` と食い違う木・`mvp.md` と食い違う木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-116（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_116_….sh` が通り、上の範囲の木で結果が分かれる。
2. すべての機能に段階が 1 つあり、MVP の機能が `roadmap.md` §2 と `mvp.md` で同じである。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
