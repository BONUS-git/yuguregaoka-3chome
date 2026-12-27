# YGO-190 G-126 TC-108 FR・NFR の番号と機能・段階の対応の確かめを check.sh の台本にする
状態: open
M: M1
種類: 実装
担当: ジョブ

## 目的
G-126 の REQ-046（機能要件・非機能要件を整理する。受ける行は NFR-111）の確かめ TC-108 を動かす。FR・NFR の番号が重ならず、各 FR に機能 F-NN と段階（`.ai/roadmap.md` §2）が対応し、`.ai/features.md` の機能が `.ai/requirements.md` の節と食い違わないことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: YGO-187、YGO-211（`.ai/roadmap.md` §4 の表のこの行の「前に要る」と同じ。`check.sh` に `scripts/checks/` のファイルをすべて動かす行を足すのは YGO-211 で、どちらも `状態: done` であること）

## 範囲
- `scripts/checks/` に台本を 1 ファイル足す（足すだけなので承認を待たない）。`.ai/tests/test-plan.md` の TC-108 のとおり、(1) FR・NFR の番号の重なり、(2) 機能のない FR と段階のない機能、(3) `.ai/features.md` と `.ai/requirements.md` の節の見出しの食い違いを確かめ、外れたら番号を出して 0 以外で終わる。
- 今分かっている食い違いの候補は、同じ変更で文書を直す: `.ai/requirements.md` の FR-120 の行の有無と、`.ai/features.md` §2 の機能の FR の列に FR-131 がないこと（FR-131 は特定の機能でなく全ての機能の API にかかる。`.ai/features.md` の説明のとおり）。決まりが要るなら `[assumed]` で決める。
- `scripts/check.sh` は変えない（`scripts/checks/` のファイルをすべて動かす行は YGO-211 が足す。台本はその行から動く）。
- シェルのテスト `test/sh/test_TC_108_….sh` を書き、TC-108 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-108`）。番号が重なる・機能のない FR・段階のない機能・節の見出しにない FR の木で 0 以外になり、そろった木で通ること。
- 台本を足したら `.ai/INDEX.md` に載せる。

## 受け入れ確認
1. TC-108（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_108_….sh` が通り、上の範囲の木で結果が分かれる。
2. `.ai/requirements.md` の FR・NFR の番号が重ならず、各 FR に機能と段階が対応し、`.ai/features.md` の機能が `.ai/requirements.md` の節と食い違わない。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
