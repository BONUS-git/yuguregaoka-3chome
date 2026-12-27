# YGO-205 G-128 TC-122 ロードマップの置き場と中身の確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-128 の REQ-087（最初に開発ロードマップを出す。受ける行は NFR-096）の確かめ TC-122 を動かす。`.ai/roadmap.md` のすべての M と段階に、含める FR・依存・受け入れ条件があり、各 M の FR が `mvp.md` (b) の M ごとの表の FR 列と同じで、`features.md` §2 の各機能の段階が `roadmap.md` §2 と食い違わず、外部 LLM の費用の見積もりが §9.1 だけにあり進捗の写しがないことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-122 のとおり確かめ、外れたら M の番号か項目を出して 0 以外で終わる。TC-111・TC-116 の台本と同じ規則を使う項目（§4 の段階の表・依存の表・A-NN は TC-111 の規則 (3)）は、重ねて書かず、REQ-087 の項目（§5・§6 の段階・依存・B-NN・C-NN、M ごとの FR、機能の段階、置き場）に絞る。
- 今のレポジトリで外れる箇所があれば、同じ変更で `roadmap.md` を直す。`.ai/mvp.md` の中身は変えない（食い違いが `mvp.md` の側にあるなら、直さず `.ai/gaps.md` に行を足す）。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_122_….sh` を書き、TC-122 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-122`）。受け入れ条件（B-NN・C-NN）のない段階の木・`mvp.md` の M ごとの表と食い違う木・`features.md` の段階と `roadmap.md` §2 が食い違う木・§9.1 以外に費用の見積もりの節がある木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-122（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_122_….sh` が通り、上の範囲の木で結果が分かれる。
2. `roadmap.md` のすべての M と段階に、含める FR・依存・受け入れ条件があり、各 M の FR が `mvp.md` (b) の M ごとの表の FR 列と同じで、`features.md` §2 の各機能の段階が `roadmap.md` §2 と食い違わない。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
