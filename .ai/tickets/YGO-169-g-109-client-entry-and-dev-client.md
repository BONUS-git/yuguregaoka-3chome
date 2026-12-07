# YGO-169 G-109 web の画面の入口のスクリプトと dev:client（MC-001〜MC-003 の前提）
状態: done
M: M1
種類: 実装

## 目的
`.ai/gaps.md` の G-109 を閉じる（見直し R1-F1）。YGO-160 が web の入口の HTML（最上位の `index.html`。viewport と `#root` だけ）を置いたが、画面を描くスクリプトの入口と開発のサーバーの起動のコマンドがないので、`.ai/roadmap.md` §4 の A-21 と `.ai/tests/test-plan.md` の「手動の確かめ」の MC-001〜MC-003（マスターが幅 360px のスマホのブラウザで登録の画面と地図の画面を確かめる）を M1 のうちに確かめられない。このチケットが入口のスクリプトと `npm run dev:client` を作り、2 つの画面をブラウザで開ける状態にする。

## 依存
- 前に要るチケット: YGO-160
- YGO-160（子 H）: `index.html` と、幅 360px とタッチに合わせた登録の画面と地図の画面（FR-128・NFR-049、ADR-0114）。

## 範囲
- 画面を描くスクリプトの入口 `src/client/main.tsx` を作り、`index.html` の `#root` に描く。`index.html` からは `<script type="module" src="/src/client/main.tsx">` で読む（Vite の既定の形 `[assumed]`）。viewport の meta は変えない（TC-092 の (4)）。
- 登録の画面と地図の画面を開き分ける最小の切り替え（例: URL の `#/register` と `#/map`。既定は登録の画面）`[assumed]`。新しい画面・経路・ルーターの依存は足さない。
- `package.json` の `scripts` に `dev:client`（Vite の開発のサーバー。`127.0.0.1:5173`、`.ai/environment.md` §3.2）と `build`（Vite の build）を足す。依存のパッケージは足さない（Vite と `@vitejs/plugin-react` は入っている）。足すなら `scripts/prepare.sh` とマニフェストも同じ変更で直す。
- web のサーバーの入口（G-088）は M2 なので、`npm run dev:client` は web が動いていなくても 2 つの画面を描けるよう、開発のサーバーだけで `/api/v1` の候補・入居の一覧・`/me` に偽の応答（fixture と同じ架空の住所。本物と見分けのつく値）を返す `[assumed]`。web が動いているときに `/api` を web へ中継する切り替え（`.ai/environment.md` §3.2 の行）は、環境変数で選べるようにする。
- `.ai/environment.md` §3.2 のクライアントの開発のサーバーの行・`.ai/tests/test-plan.md` の「手動の確かめ」の節の前置き・`.ai/gaps.md` の G-109 を、作ったものに合わせて書き直す（G-109 は閉じる）。

## 直さないところと理由
- MC-001〜MC-003 の項目と結果: マスターが確かめる（無人のジョブは実機を使えない）。
- web のサーバーの入口と起動でのキューの入れ方: G-088（M2）。
- `.ai/api.md` と `src/client/api/`: YGO-159 が受け持つ。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-169 G-109 web の画面の入口のスクリプトと dev:client（MC-001〜MC-003 の前提）`・`状態: done`・`M: M1`・`種類: 実装`。
2. 前に要るチケット YGO-160 の 2 行目が `状態: done`。依存の節の前に要るチケットの行と `.ai/roadmap.md` §4 の土台のチケットの表のこの行の前に要るチケットの列が同じ。
3. `index.html` が `src/client/main.tsx` を読み、viewport の meta がちょうど 1 つで `width=device-width` を含み `user-scalable=no`・`maximum-scale` を含まない（TC-092 がそのまま通る）。
4. `package.json` の `scripts` に `dev:client` と `build` があり、`dev:client` が web なしで登録の画面と地図の画面を開ける（偽の応答の値はどれも本物と見分けのつく偽の値）。
5. `.ai/gaps.md` の G-109 が閉じ（理由の列に作ったものと「残りはない」、出どころの列に `（YGO-169）`）、`.ai/environment.md` §3.2 と `.ai/tests/test-plan.md` の「手動の確かめ」の前置きが今の状態と同じ。
6. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
7. `.ai/environment.md` §3.2・§8.1 の `CLIENT_DEV_API_TARGET` の断る条件（`http:` のループバックでなければ値を出さずに断る）と画面の開き分け（`screenOfHash`）を、部品の TC-100（`.ai/tests/test-plan.md`、`.ai/roadmap.md` §4 のこの行の TC の列）の `test/test_TC_100_client_entry_parts.test.tsx` が確かめる。開発のサーバーは起こさない。
8. `.ai/tests/test-plan.md` の「手動の確かめ」の前置きと `.ai/environment.md` §3.2 が、A-21 と同じく MC-001〜MC-003 をスマホの実機で確かめると書き、実機で開く手順（`npm run dev:client -- --host`、レポジトリの設定は広げない）を同じ文で書く。

## 変更の説明
画面を描くスクリプトの入口と `npm run dev:client` を作り、マスターが MC-001〜MC-003 で登録の画面と地図の画面をスマホの実機のブラウザに開けるようにした（G-109）。中継先の守りと画面の開き分けは部品の TC-100 で確かめる。
