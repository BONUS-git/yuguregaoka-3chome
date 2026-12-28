# YGO-224 G-093 Cookie だけの経路の Origin の検査
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-093 の (b)。状態を変える Cookie だけの認証の経路（`PATCH /api/v1/me`・M2 の住所録・手紙の書き込み）に共通の onRequest のフックを `buildApp` に足し、`Origin` が要求の `Host` と同じ起点でない要求と独自ヘッダのない要求を断る（`security.md` §3.5・T-08）。トークンの経路は ADR-0116 の D9（YGO-157 が実装済み）のままで、食い違わないようにする。

## 範囲
### やること
- 共通のフックを `src/app.ts` の組み立てに足し、状態を変える Cookie だけの経路に当てる。
- 断る形（401 か 403 のどちらか、code）は `api.md` §5 のエラーの表の既存の code から選び、表にない code は足さない `[assumed]`。
- TC を `.ai/tests/test-plan.md` の M2 の表の続きの番号で足し、テストを書く（種類は API）。

### やらないこと
- `residentRateLimit` の移動（G-105 のチケット）・IP の流量の制限のまとめ（G-106 のチケット）。
- トークンの経路の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [x] 1. `Origin` が違う・独自ヘッダのない状態を変える Cookie だけの要求を断るテストが `test/` にあり、テスト項目書にその TC の行がある
- [x] 2. トークンの経路の既存の TC（TC-095）が、`Authorization` つきの要求と期待値を変えずに通る
- [x] 3. `.ai/security.md` §3.5 の CSRF の記述が実装と同じ
- [x] 4. `.ai/gaps.md` G-093 の閉じる条件（M2 の TC で確かめる）が満たされ、行の理由が今の状態に書き直されている
- [x] 5. 足した TC の番号が `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、test-plan のその行の最後の列がこのチケットの ID
- [x] 6. `sh scripts/check.sh` が通る
