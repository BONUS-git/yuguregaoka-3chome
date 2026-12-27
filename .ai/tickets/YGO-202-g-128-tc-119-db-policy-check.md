# YGO-202 G-128 TC-119 DB 設計方針の確かめを check.sh の台本にする
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-128 の REQ-083（最初に DB 設計方針を出す。受ける行は NFR-106）の確かめ TC-119 を動かす。`.ai/db.md` に方針の節と表の一覧があり、ADR-0001 系（内部 ID）と暗号化の ADR に結び付いていることを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-119 のとおり、(1) 原則の節と論理モデルの節、(2) 関連 ADR の行に内部 ID の ADR（0001〜0012）と暗号化の ADR、(3) 挙げた ADR のファイルがあることを確かめ、外れたら節か ADR の番号を出して 0 以外で終わる。
- 今のレポジトリで外れる箇所があれば、同じ変更で `db.md` を直す。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_119_….sh` を書き、TC-119 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-119`）。節のない木・暗号化の ADR のない木・ADR のファイルがない木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-119（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_119_….sh` が通り、上の範囲の木で結果が分かれる。
2. `db.md` に方針の節と表の一覧があり、内部 ID の ADR と暗号化の ADR に結び付いている。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
