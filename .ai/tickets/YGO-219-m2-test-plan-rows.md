# YGO-219 M2 の FR ごとにテスト項目を置く
状態: done
M: M2
種類: テスト項目
担当: ジョブ
親: なし
依存: なし

## 目的
次の M（M2）の準備。`.ai/roadmap.md` の M2 の行にある FR ごとに、`.ai/tests/test-plan.md` に TC を 1 つ以上置き、M2 を今の M にしたときにすぐ実装に入れるようにする。

## 範囲
### やること
- `.ai/roadmap.md` の `- M2:` の行の FR（19 件。〜 の範囲はない）のうち、TC がまだないもの 17 件に、TC-129〜TC-147 を足す。
- 種類は API と結合だけ。「部品」は置かない（道具のチケットが要るため）。
- FR の文（`.ai/requirements.md`）と食い違う TC は作らない。`.ai/api.md`（§5 のエラーの表・§7 の F-04・F-09 の状態コード）・`.ai/db.md` に照らして、状態コードと code を合わせた（投函の受け付けは 202、本文が長すぎるときは 400 `body_too_long`、知り合いでない宛先は 422 `not_acquainted`）。FR の文の食い違いはなかったので、`.ai/gaps.md` の行は足さない。
- `.ai/INDEX.md` にこのチケットの行を足す。

### やらないこと
- M2 のコードのチケット（M2 を今の M にしたときにまとめて切る）。
- `.ai/roadmap.md`・`.ai/mvp.md`・`.ai/requirements.md`・コード・scripts・依存・CI の変更。
- FR-114・FR-124 の M2 の部分の TC（M2 を今の M にするときに足す）。

## 受け入れ確認
- [x] 1. test-plan.md の表で、roadmap.md の M2 の行のすべての FR に TC が 1 つ以上ある
- [x] 2. 足した TC の行の 2 列目が、roadmap.md の M2 の行にある FR-NNN だけである
- [x] 3. 足した TC の種類に「部品」がない
- [x] 4. `.ai/INDEX.md` に `.ai/tickets/YGO-219-m2-test-plan-rows.md` の行がある
- [x] 5. `sh scripts/check.sh` が通る（CI の initdb の段で止まるのは G-123・YGO-206 の件）
- [x] 6. チケットの `状態:` が done
