# YGO-230 G-096 型の検査を check.sh の段に足す
状態: open
M: M2
種類: 道具の追加
担当: ジョブ
親: YGO-220
依存: なし

## 目的
`.ai/gaps.md` G-096。`tsconfig.json` を置き、`tsc --noEmit` を `scripts/check.sh` の段に足し、型の誤りで失敗することをシェルのテストで確かめる（`environment.md` §4.1 の 3）。M2 の住所録・手紙のコードとテストは型の検査を通す。

## 範囲
### やること
- `tsconfig.json` を置き、既存のコード・テスト全体を型の検査に通す（型の誤りは直す）。TypeScript の依存が `package.json` になければマニフェストだけを足す（ロックファイルは秘書が作る）。
- `scripts/check.sh` に名前つきの段を足す（命令を変える変更なので、マスターの承認を待つ）。
- 型の誤りのある木で段が失敗し、`tsconfig.json` がないのにコードがある木も失敗にすることを、`test/sh/` のテスト（TC つき）で確かめる。

### やらないこと
- 振る舞いの変更。

## 依存
- 前に要るチケット: なし

## 受け入れ確認
- [ ] 1. `tsconfig.json` がある
- [ ] 2. `scripts/check.sh` に `tsc --noEmit` の段があり、名前がついている
- [ ] 3. 型の誤りで失敗する木と、`tsconfig.json` がないのに `src/` がある木で失敗する木を、`test/sh/` のテストが確かめ、テスト項目書にその TC の行がある
- [ ] 4. `.ai/environment.md` §4.1 の 3 が今の状態と同じ
- [ ] 5. マスターが `scripts/check.sh` の変更を承認している（承認の記録が `.ai/` の文書にある）
- [ ] 6. 足した TC の番号が `.ai/roadmap.md` §4 の M2 の表のこのチケットの行の TC の欄にあり、test-plan のその行の最後の列がこのチケットの ID
- [ ] 7. `sh scripts/check.sh` が通る
