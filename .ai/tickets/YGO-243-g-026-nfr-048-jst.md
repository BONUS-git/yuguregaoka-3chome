# YGO-243 G-026 NFR-048 を日本語・JST だけに書き直す
状態: open
M: M2
種類: 文書の更新
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-026。`.ai/requirements.md` の NFR-048 の「未確定（open-questions へ）」を、日本語・JST だけとする決定（`api.md` §3、OQ-034）で書き直す。

## 範囲
### やること
- NFR-048 を `api.md` §3 と同じ決定で書き直す。

### やらないこと
- `.ai/mvp.md` の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `.ai/requirements.md` の NFR-048 が日本語・JST だけと書き、「未確定」の語が残らない
- [ ] 2. `.ai/gaps.md` G-026 の理由が今の状態に書き直されている
- [ ] 3. `sh scripts/check.sh` が通る
