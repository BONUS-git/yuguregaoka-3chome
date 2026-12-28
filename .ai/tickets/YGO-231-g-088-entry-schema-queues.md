# YGO-231 G-088 web・worker の入口で pg-boss のスキーマとキューを入れる
状態: done
M: M2
種類: 実装
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-088。web と worker の入口（起動のコマンドを含む）を作り、起動のときに `scripts/queue-install.mjs` と同じ手順（`start()` で `pgboss` のスキーマを作り、`src/jobs/queues.ts` の各キューを `createQueue`）を動かす。M2 の手紙の投函・M3 の配達が、本番の起動でキューを使えるようにする。

## 範囲
### やること
- web の入口（`src/server.ts`）と worker の入口（`src/worker.ts` の直接の起動）、起動のコマンド（`node --import ./scripts/node-ts-hooks.mjs src/server.ts`・`… src/worker.ts`。`.ai/environment.md` §3.2）。`package.json` の `scripts` には足さない `[assumed]`: マニフェストを変えず、依存もロックファイルも動かさないため。コマンドは environment.md が正本で、TC-154 が書いてあるとおりに動くことを確かめる。
- 起動時のスキーマとキューの作成（何度起動しても失敗しない）。
- TC を `.ai/tests/test-plan.md` に足し、テストを書く（種類は結合）。

### やらないこと
- `trustProxy` の決定（G-090 のチケット）・デプロイ。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [x] 1. 入口が起動のときにスキーマとキューを作り、2 回起動しても失敗しないことをテストが確かめ、テスト項目書にその TC の行がある
- [x] 2. `.ai/environment.md` の起動のコマンドの記述が実装と同じ
- [x] 3. `.ai/gaps.md` G-088 の閉じる条件が満たされ、行の理由が今の状態に書き直されている
- [x] 4. 足した TC の番号が `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、test-plan のその行の最後の列がこのチケットの ID
- [x] 5. `sh scripts/check.sh` が通る
