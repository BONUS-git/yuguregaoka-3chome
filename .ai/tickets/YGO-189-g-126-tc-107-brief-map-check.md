# YGO-189 G-126 TC-107 構想の見出しと要求仕様の対応の確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-126 の REQ-045（構想を分析して要求仕様を作る。受ける行は NFR-110）の確かめ TC-107 を動かす。構想のすべての見出しが `.ai/brief-map.md` で 1 つ以上の FR・NFR か「範囲の外」に結び付き、印のない FR・NFR が `.ai/requirements.md` に 1 行もないことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-107 のとおり、(1) `.ai/brief.md` の見出しがすべて `.ai/brief-map.md` の表の 1 列目にあること、(2) 4 列目の「FR・NFR か 範囲の外」が空でなく、書いた番号が `.ai/requirements.md` に行を持つこと、(3) `.ai/requirements.md` の FR・NFR の行に `[explicit]`・`[inferred]`・`[assumed]` のどれかがあることを確かめ、外れたら行を出して 0 以外で終わる。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_107_brief_map_check.sh` を書き、TC-107 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-107`）。見出しの対応がない・列が空・存在しない番号・印のない行の木で 0 以外になり、そろった木で通ること。
- 今の文書で外れる行（印のない FR・NFR など）があれば、同じ変更で直す。`.ai/brief.md` は変えない。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-107（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_107_brief_map_check.sh` が通り、上の範囲の木で結果が分かれる。
2. `.ai/brief.md` のすべての見出しが `.ai/brief-map.md` の表にあり、4 列目が空でない。
3. 印のない FR・NFR の行が `.ai/requirements.md` に 1 行もない。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
5. 足したファイルが `.ai/INDEX.md` にある。
