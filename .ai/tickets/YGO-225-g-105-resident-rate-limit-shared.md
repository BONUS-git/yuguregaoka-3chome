# YGO-225 G-105 residentRateLimit を共通の場所へ
状態: open
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: YGO-224

## 目的
`.ai/gaps.md` G-105。`residentRateLimit` を `src/domain/auth/sessions.ts` から共通の場所に移し、`PATCH /api/v1/me` の onRequest を、無名の関数でなく `residentRateLimit(deps, 'default')` にそろえる。振る舞いは変えない。

## 範囲
### やること
- `residentRateLimit` を共通の場所へ移し、呼び出しの import を直す。
- `PATCH /api/v1/me` がそれを使う形にする。

### やらないこと
- 振る舞いの変更・IP ごとの制限のまとめ（G-106 のチケット）。

## 依存
- 前に要るチケット: YGO-224

## 受け入れ確認
- [ ] 1. `PATCH /api/v1/me` の onRequest が `residentRateLimit` を使っている
- [ ] 2. `residentRateLimit` の定義が `sessions.ts` の外にある
- [ ] 3. 既存の流量の制限の TC のテストが書き換えなしで通る
- [ ] 4. `sh scripts/check.sh` が通る
