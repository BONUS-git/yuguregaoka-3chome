# YGO-225 G-105 residentRateLimit を共通の場所へ
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: YGO-224

## 目的
`.ai/gaps.md` G-105。`residentRateLimit` を `src/routes/sessions.ts` から共通の場所（`src/http/session-auth.ts`、認証の要る経路の onRequest のフックの置き場）に移し、`PATCH /api/v1/me` の onRequest を、無名の関数でなく `residentRateLimit(deps, 'default')` にそろえる。`GET /api/v1/profiles/{address}` の同じ形の無名の関数も `residentRateLimit(deps, ROUTE)` にそろえる。振る舞いは変えない。

## 範囲
### やること
- `residentRateLimit` を共通の場所へ移し、呼び出しの import を直す。
- `PATCH /api/v1/me` がそれを使う形にする。
- 移した部品のテスト TC-149 を足す（`test/test_TC_149_resident_rate_limit_hook.test.ts`）。

### やらないこと
- 振る舞いの変更・IP ごとの制限のまとめ（G-106 のチケット）。

## 依存
- 前に要るチケット: `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の依存が done

## 受け入れ確認
- [x] 1. `PATCH /api/v1/me` の onRequest が `residentRateLimit` を使っている
- [x] 2. `residentRateLimit` の定義が `sessions.ts` の外にある
- [x] 3. 既存の流量の制限の TC のテストが書き換えなしで通る
- [x] 4. 足した TC の番号が `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、`.ai/tests/test-plan.md` のその行の最後の列がこのチケットの ID
- [x] 5. `sh scripts/check.sh` が通る
