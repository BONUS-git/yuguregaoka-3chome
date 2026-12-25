# YGO-192 G-126 TC-110 M1 の設計の文書の確かめのテストを書く
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-126 の REQ-049（DB・API・バッチ・画面を設計する。受ける行は NFR-113）の確かめ TC-110 を動かす。M1 の FR の経路・表・ジョブ・画面が `.ai/db.md`・`.ai/api.md`・`.ai/async.md`・`.ai/design/mock/` と `.ai/features.md` のどこかで型と例外の応答まで書かれ、`.ai/diagrams/m1-er.md`・`.ai/diagrams/m1-registration-sequence.md` が文書と食い違わないことを、`sh scripts/check.sh` が毎回確かめる。

## 依存
- 前に要るチケット: なし
- 待つもの: なし。

## 範囲
- `.ai/tests/test-plan.md` の TC-110 のとおり、`test/test_TC_110_….test.ts` に Vitest のテストを書く（テストの名前の頭に `TC-110`。DB なし）。M1 の経路・表・ジョブ・画面の名前が文書にあるか、例外の応答の状態コードまで書かれているか、2 つの図の表・列・経路が `.ai/db.md` §2・`.ai/api.md` §7 と合うかを確かめ、見つからないものと食い違いは名前を出して失敗にする。
- 今の文書で外れるものがあれば、同じ変更で直す。
- テストを足したら `.ai/INDEX.md` の該当の行に載せる。

## 受け入れ確認
1. TC-110（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）のテストが `sh scripts/check.sh` で通る。
2. M1 の FR の経路・表・ジョブ・画面が文書に型と例外の応答まで書かれ、2 つの図が文書と食い違わない（経路の型は状態コードの列で代える `[assumed]`。応答の本文の形を確かめる TC はない。`.ai/tests/test-plan.md` の TC-110）。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
4. 足したファイルが `.ai/INDEX.md` にある。
