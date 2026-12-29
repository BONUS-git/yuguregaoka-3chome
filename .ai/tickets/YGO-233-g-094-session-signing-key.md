# YGO-233 G-094 SESSION_SIGNING_KEY の扱いを決める
状態: done
M: M2
種類: 決定
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-094。セッションの Cookie の値とトークンは 32 バイトの乱数で SHA-256 だけを引くので、`SESSION_SIGNING_KEY` は読み込むが使っていない。鍵を設定の一覧から除くか、値に署名して使うかを ADR で決め、`src/config.ts` と文書をそろえる。

## 範囲
### やること
- 決定を ADR に書く（技術の決定なので自分で決め、`[assumed]` を付けて理由を書く）。
- `src/config.ts` と、`environment.md` §8.1・§8.3、`security.md` §6.1・§6.3・§6.4 を決定にそろえる。

### やらないこと
- セッションの形式の変更（署名して使うと決めた場合を除く）・マスターに聞く問いの追加。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [x] 1. 決定を書いた ADR が `.ai/adr/` にあり、`採用` である
- [x] 2. `src/config.ts` と `.ai/environment.md` §8.1・§8.3 の `SESSION_SIGNING_KEY` の扱いが ADR と同じ
- [x] 3. `.ai/security.md` §6.1・§6.3・§6.4 が ADR と同じ
- [x] 4. `.ai/gaps.md` G-094 の閉じる条件が満たされ、行の理由が今の状態に書き直されている
- [x] 5. `sh scripts/check.sh` が通る

## 結果
ADR-0125 で `SESSION_SIGNING_KEY` を設定から除くと決め、`src/config.ts`・テスト・`environment.md`・`security.md`・関係する文書をそろえた。
