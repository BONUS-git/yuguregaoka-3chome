# YGO-227 G-104 HMAC の条件を共通の関数に
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-104。`login.ts` と `mail-token-request.ts` が HMAC の (版, 値) の条件を手書きしているのを、`emailHmacPairsCondition` を使う形にする。振る舞いは変えない。

## 範囲
### やること
- 2 か所を `emailHmacPairsCondition` の呼び出しに替える。
- その関数のテスト TC-151（`test/test_TC_151_email_hmac_pairs_condition.test.ts`）を足す。

### やらないこと
- 振る舞いの変更・鍵輪の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [x] 1. `login.ts` と `mail-token-request.ts` が `emailHmacPairsCondition` を使い、(版, 値) の条件の手書きが残っていない
- [x] 2. 既存の TC のテストが書き換えなしで通る
- [x] 3. `sh scripts/check.sh` が通る
- [x] 4. TC-151 が roadmap §4 のこの行にあり、test-plan のその行の最後の列が YGO-227
