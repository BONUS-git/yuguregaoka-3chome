# YGO-198 G-127 TC-115 要求仕様書の節と印の確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-127 の REQ-079（最初にプロダクト要求仕様書を出す。受ける行は NFR-102）の確かめ TC-115 を動かす。`.ai/requirements.md` に §1〜§4 があり、すべての FR・NFR に出どころの印があることを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-115 のとおり、(1) `.ai/requirements.md` に `## 1.`〜`## 4.` の見出しがあること、(2) FR・NFR の行のすべてが `[explicit]`・`[inferred]`・`[assumed]` のどれかを持つことを確かめ、外れたら見出しか番号を出して 0 以外で終わる。印の数え方は、TC-107 の台本（YGO-189）と同じ規則にそろえる（先に足されていれば同じ規則を使い、なければこの台本で決めて `[assumed]` と書く）。
- 今のレポジトリで外れる箇所があれば、同じ変更で文書を直す。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_115_….sh` を書き、TC-115 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-115`）。§3 の見出しのない木・印のない行の木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-115（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_115_….sh` が通り、上の範囲の木で結果が分かれる。
2. `.ai/requirements.md` に §1〜§4 があり、印のない FR・NFR の行がない。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
