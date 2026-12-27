# YGO-197 G-127 TC-114 再発防止の台本が動くことの確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-127 の REQ-075（同じ失敗を繰り返さないよう、必要に応じて自分の開発プロセスを改善する。受ける行は NFR-100）の確かめ TC-114 を動かす。`.ai/retros.md` の節のうち、気づけなかった理由に確かめの不足を書いたものが、`scripts/checks/` の台本か `check.sh` の段と `test/sh/` のテストを持ち、その台本が `check.sh` から動くことを、`sh scripts/check.sh` が毎回確かめる。同じ根本原因の項の繰り返しの確かめ（MC-008）は秘書が行う。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-114 のとおり、(1) 確かめの不足の節が台本か段の名前とテスト（`test_TC_NNN_…`）を書き、その TC がテスト項目書にあること、(2) 台本が `scripts/checks/` にあり `check.sh` が動かすこと、(3) 欠ける節は見出しを出して 0 以外で終わることを確かめる。「確かめの不足」の節の見分け方は `[assumed]` で決め、台本の先頭に書く。
- 今の `retros.md` で外れる節があれば、同じ変更で節を直す（過去の節を書き換えず、再発防止に台本の名前を足す形を優先する）。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_114_….sh` を書き、TC-114 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-114`）。台本のない節の木・テストのない節の木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。
- `retros.md` の確かめの不足の節のうち、`check.sh` の段にシェルのテストがなかった 2 つ（11-26 の YGO-062 の 2 回目の節の土台のファイルの段・11-26 の 380a19 の節の 1 の段）の確かめとして、`test/sh/test_TC_126_check_base_files.sh`（TC-126）と `test/sh/test_TC_125_check_node_stage.sh`（TC-125）を足す。TC-114 の台本を緩めると (3) の「欠ける節で失敗する」が弱まるので、テストを足す（`.ai/tests/test-plan.md` に TC-125・TC-126 の行を置き、`roadmap.md` §4 のこの行の TC の列に足した）。
- 12-03 の R-084 の節・12-01 の R-083 の節の再発防止に、既にある段のテスト（TC-087・TC-088・TC-089）のファイル名を足す。過去の文は書き換えず、再発防止に 1 行足す（ほかの節も同じ形）。

## 受け入れ確認
1. TC-114（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_114_….sh` が通り、上の範囲の木で結果が分かれる。
2. `retros.md` の確かめの不足の節が、どれも台本か段とテストを持つ。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
5. TC-125・TC-126 の `test/sh/test_TC_125_check_node_stage.sh`・`test/sh/test_TC_126_check_base_files.sh` が通る。
