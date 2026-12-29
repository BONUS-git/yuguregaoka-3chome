# YGO-232 G-090 信じるプロキシ（trustProxy）を決めて buildApp に渡す
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: YGO-231

## 目的
`.ai/gaps.md` G-090。登録の経路の流量の制限は IP の主体に `request.ip` を使う。プロキシの後ろに置くとすべての要求が 1 つの IP になるので、どのプロキシの `X-Forwarded-For` を信じるか（Fastify の `trustProxy`）を決め、`buildApp` に渡す。

## 範囲
### やること
- `trustProxy` の値を環境変数で選べる形にし（既定は信じない `[assumed]`）、web の入口が `buildApp` に渡す。ADR に決定を書く。
- 信じない設定では `X-Forwarded-For` を無視し、信じる設定では先頭の信頼できる IP を主体にすることを、テストで確かめる（TC を足す）。
- `environment.md` の設定の一覧と `security.md` §3.5 に書く。

### やらないこと
- デプロイ・ロードバランサーの設定。

## 依存
- 前に要るチケット: YGO-231

## 受け入れ確認
- [x] 1. 決定を書いた ADR が `.ai/adr/` にあり、`採用` である
- [x] 2. `X-Forwarded-For` を無視する設定と信じる設定の振る舞いを、テストが確かめ、テスト項目書にその TC の行がある
- [x] 3. `.ai/environment.md` の設定の一覧にその環境変数がある
- [x] 4. `.ai/gaps.md` G-090 の閉じる条件が満たされ、行の理由が今の状態に書き直されている
- [x] 5. 足した TC（TC-155）の番号が `roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、test-plan のその行の最後の列がこのチケットの ID
- [x] 6. `sh scripts/check.sh` が通る
