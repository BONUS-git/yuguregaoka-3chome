# YGO-226 G-106 IP ごとの流量の制限を 1 か所に
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: YGO-225

## 目的
`.ai/gaps.md` G-106。2 つある `emailToCount`（`sessions.ts`・`auth-requests.ts`）と、`registrations.ts`・`sessions.ts`・`auth-requests.ts` でくり返す IP ごとの制限の `onRequest` を、1 つの関数（例: `ipRateLimit(deps, route, subjects)`）にまとめる。振る舞いは変えない。同じ形の `addresses.ts`・`password-resets.ts`・`email-verifications.ts` の `onRequest` も、同じ関数にそろえる（YGO-225 で `profiles.ts` をそろえたのと同じ扱い）。

## 範囲
### やること
- 共通の関数を、G-105 のチケットが置いた共通の場所（`src/http/session-auth.ts`）に足し、3 つの経路と、同じ形の残りの 3 つのファイルがそれを使う形にする。
- 部品の TC-150 を足す（`test/test_TC_150_ip_rate_limit_hook.test.ts`）。

### やらないこと
- 振る舞いの変更。

## 依存
- 前に要るチケット: YGO-225

## 受け入れ確認
- [x] 1. `emailToCount` の定義が 1 か所だけ
- [x] 2. 3 つの経路が同じ関数を使っている
- [x] 3. 既存の流量の制限の TC のテストが書き換えなしで通る
- [x] 4. `sh scripts/check.sh` が通る
- [x] 5. TC-150 が `.ai/roadmap.md` §4 のこのチケットの行にあり、`.ai/tests/test-plan.md` のその行の最後の列が YGO-226
