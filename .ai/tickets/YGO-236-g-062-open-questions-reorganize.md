# YGO-236 G-062 open-questions.md の経緯の節をまとめ直す
状態: open
M: M2
種類: 文書の更新
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-062。`.ai/open-questions.md` の §5.1〜§5.32 と §6 の経緯の節・旧 ID の対応表を、§2 の表と今の状態の節にまとめ直す。経緯は git と ADR にある。

## 範囲
### やること
- 経緯の節を消し、今の状態（問い・状態・決定の ADR）だけを残す。
- `scripts/checks/` の未確定事項の点検（`open-questions-table.sh`・`open-questions.sh`・`open-questions-scope.sh`）が通る形にする。
- 地図 `.ai/INDEX.md` の該当の記述を今の状態に直す。

### やらないこと
- 要回答の追加・答えの反映・既存の OQ の状態の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `.ai/open-questions.md` に `§5.` の経緯の節と旧 ID の対応表がない
- [ ] 2. §2 の表の OQ の行が、変更の前と同じ数で残っている
- [ ] 3. `.ai/INDEX.md` の `open-questions.md` の記述が今の構成と同じ
- [ ] 4. `sh scripts/check.sh` が通る
