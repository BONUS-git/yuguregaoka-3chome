# YGO-242 G-025 NFR-041 の書き方をそろえる
状態: open
M: M2
種類: 文書の更新
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-025。`.ai/requirements.md` の NFR-041 を、WCAG 2.2 AA を目標とする `[assumed]`（OQ-033）の書き方にそろえる。

## 範囲
### やること
- NFR-041 の「未確定」の書き方を、決定の書き方に直す。値は変えない。

### やらないこと
- `.ai/mvp.md` の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `.ai/requirements.md` の NFR-041 に「open-questions へ」「未確定」の語が残らない
- [ ] 2. NFR-041 が WCAG 2.2 AA を目標と書いている
- [ ] 3. `.ai/gaps.md` G-025 の理由が今の状態に書き直されている
- [ ] 4. `sh scripts/check.sh` が通る
