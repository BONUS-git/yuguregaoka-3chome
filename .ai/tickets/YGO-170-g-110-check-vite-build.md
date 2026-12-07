# YGO-170 G-110 check.sh に vite build の段を足し、画面の入口が組み立てられることを確かめる
状態: done
M: M1
種類: 指摘の対応

## 目的
`.ai/gaps.md` の G-110 を閉じる。YGO-169 は受け入れ確認 4（`npm run dev:client` が web なしで登録の画面と地図の画面を開ける）を、vite を一度も動かさずに done にした。`scripts/check.sh` は vitest だけを動かし `vite build` を通さないので、入口のスクリプト `src/client/main.tsx` と `vite.config.ts` が組み立てられることはどこにも記録がない。マスターの MC-001〜MC-003（`.ai/roadmap.md` §4 の A-21、FR-128）はこれを前提にする。このチケットが、組み立てが通ることを `check.sh` の段にして、push のたびに確かめられるようにする。

## 依存
- 前に要るチケット: YGO-169
- YGO-169（done）: 画面を描くスクリプトの入口 `src/client/main.tsx`・`vite.config.ts`・`package.json` の `dev:client` と `build`（G-109）。

## 範囲
- `scripts/check.sh` に、ネットワークなしで動く `npx --no-install vite build` の段を足す。組み立ての出力は一時のディレクトリか `.gitignore` にある `dist/` に書き、`git status` に出さない `[assumed]`。組み立てが失敗したら、その段の名前を出して 0 以外で終わる。
- 確かめる相手があるのに段を飛ばすことになる組み合わせは失敗にする: `index.html` か `vite.config.ts` があるのに `package.json` の `scripts.build` がないとき、`index.html` か `vite.config.ts` があるのに `node_modules/vite` がないとき。どちらもないときは、その段で止まらない。
- シェルのテスト `test/sh/test_TC_101_check_vite_build.sh` を書き、`.ai/tests/test-plan.md` の TC-101 を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-101`）。
- `.ai/gaps.md` の G-110 を閉じ（理由の列に作ったものと残りのなさ、出どころの列に `（YGO-170）`）、`.ai/environment.md` §4（§4.1 の `check.sh` の流れ）が今の状態と食い違えば同じ変更で直す。

## 直さないところと理由
- `npm run dev:client` の起動: 開発のサーバーを起こし、終わる確かめにならないので `check.sh` に入れない。2 つの画面が開けることは、マスターが MC-001〜MC-003 の手順の最初で `dev:client` を起こして確かめる（G-110 の暫定、A-21）。
- 依存のパッケージ: 足さない（Vite と `@vitejs/plugin-react` は入っている）。足すなら `scripts/prepare.sh` とマニフェストも同じ変更で直す。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-170 G-110 check.sh に vite build の段を足し、画面の入口が組み立てられることを確かめる`・`状態: done`・`M: M1`・`種類: 指摘の対応`。
2. 前に要るチケット YGO-169 の 2 行目が `状態: done`。依存の節の前に要るチケットの行と `.ai/roadmap.md` §4 の土台のチケットの表のこの行の前に要るチケットの列が同じ（`YGO-169`）。
3. `scripts/check.sh` に `npx --no-install vite build` の段があり、`sh scripts/check.sh` のあとで組み立ての出力が `git status` に出ない。
4. TC-101（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/sh/test_TC_101_check_vite_build.sh` が、組み立てが失敗するとき・`index.html` か `vite.config.ts` があるのに `scripts.build` がないとき・`node_modules/vite` がないときに `check.sh` が 0 以外で終わり、どちらもないときにその段で止まらないことを確かめる。
5. `sh scripts/check.sh` がネットワークなしで `vite build` を通したうえで、終了コード 0 で `check: ok` で終わる。
6. `.ai/gaps.md` の G-110 が閉じ（出どころの列に `（YGO-170）`）、`.ai/environment.md` §4 の `check.sh` の流れが今の状態と同じ。
