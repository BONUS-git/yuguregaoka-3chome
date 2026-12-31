# YGO-278 R-124 LOG_LEVEL を読むがどこでも使わない（文書と食い違う）
状態: open
M: M2
種類: 文書の更新
担当: ジョブ
親: なし
依存: なし

## 目的

R-124（点検の C-010、レビュー 0025）。`.ai/environment.md` の LOG_LEVEL の説明を今の実装に合わせる。直すのは文書だけ。

## 範囲

- `.ai/environment.md` §8.1 の LOG_LEVEL の表の行と、既定の値の箇条
- src・test・ほかの文書の決定は変えない

## 依存

- 前に要るチケット: なし

## 受け入れ確認

- [ ] §8.1 の LOG_LEVEL の行に、web と worker は読んで値を確かめるだけで、ログの出し方は変わらないと書いてある
- [ ] 受け付ける値と既定の `info` が `src/config.ts` の `LOG_LEVELS` と既定の値と同じ
- [ ] `.ai/environment.md` に「LOG_LEVEL でログの細かさが変わる」と読める所が残っていない
- [ ] src・test を変えていない
