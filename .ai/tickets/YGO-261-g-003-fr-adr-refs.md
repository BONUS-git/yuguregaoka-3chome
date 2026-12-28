# YGO-261 G-003 FR-122・FR-053 に決定の ADR の参照を足す
状態: open
M: M2
種類: 文書の更新
担当: ジョブ
親: YGO-221
依存: なし

## 目的
`.ai/gaps.md` G-003。OQ-081 は決定（ADR-0065・ADR-0066）。`.ai/requirements.md` の FR-122・FR-053 に、決定の ADR の参照を足す。

## 範囲
### やること
- FR-122 の出どころに ADR-0065・ADR-0066 を、FR-053 に ADR-0065 を足す。

### やらないこと
- FR の中身の変更・`.ai/mvp.md` の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `.ai/requirements.md` の FR-122 の行に ADR-0065 と ADR-0066 がある
- [ ] 2. `.ai/requirements.md` の FR-053 の行に ADR-0065 がある
- [ ] 3. `.ai/gaps.md` G-003 の理由が今の状態に書き直されている
- [ ] 4. `sh scripts/check.sh` が通る
