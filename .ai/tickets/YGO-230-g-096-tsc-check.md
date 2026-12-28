# YGO-230 G-096 型の検査を `scripts/checks/` の点検に足す
状態: done
M: M2
種類: 道具の追加
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-096。`tsc --noEmit` を `scripts/checks/typecheck.sh`（`check.sh` が別のプロセスで動かす点検。設定は台本の引数に持ち、`tsconfig.json` は置かない）に足し、型の誤りで失敗することをシェルのテストで確かめる（`environment.md` §4.1 の 3）。`scripts/check.sh` の命令は変えない。M2 の住所録・手紙のコードとテストは型の検査を通す。

## 範囲
### やること
- 既存のコード・テスト全体を型の検査に通す（型の誤りがあれば直す）。TypeScript の依存は `package.json` にすでにあるので、マニフェストは変えない。
- `scripts/checks/typecheck.sh` を足す（`check.sh` の `scripts/checks/*` を動かす行が動かす。`check.sh` は変えない）。
- 型の誤りのある木で点検が失敗し、コードがあるのに `node_modules/typescript` がない木も失敗にすることを、`test/sh/` のテスト（TC-153）で確かめる。

### やらないこと
- 振る舞いの変更。
- `scripts/check.sh` の命令の変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [x] 1. `scripts/checks/typecheck.sh` が設定を引数に持ち、`tsconfig.json` を置いていない
- [x] 2. `scripts/checks/typecheck.sh` があり、`scripts/check.sh` は変えていない
- [x] 3. 型の誤りで失敗する木と、コードがあるのに `node_modules/typescript` がない木で失敗する木を、`test/sh/test_TC_153_typecheck_check.sh` が確かめ、テスト項目書に TC-153 の行がある
- [x] 4. `.ai/environment.md` §4.1 の 3 が今の状態と同じ
- [x] 5. TC-153 が `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、test-plan のその行の最後の列がこのチケットの ID
- [x] 6. `sh scripts/check.sh` が通る
