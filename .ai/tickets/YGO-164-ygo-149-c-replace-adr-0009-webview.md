# YGO-164 K-023 ADR-0009 を WebView のアプリ化の方針を含む ADR で置き換える（YGO-149 の子 C）
状態: done
M: M1
種類: 決定

## 目的
YGO-149（WAL-01）の子 C。`.ai/triage.md` の仕分け 29 の K-023（ADR-0009 の置き換え）を、この 1 変更で行う。
ADR-0009（TypeScript・Fastify・React と Vite。ネイティブアプリは作らない）は、マスターが壁打ちで採用した WAL-01（MVP の後に WebView のアプリへ包めるようにする）と食い違っている。ADR-0009 を丸ごと置き換える ADR を 1 つ入れ、ADR-0009 を指す文書をその ADR に向ける。
YGO-151（R-090）が切った。仕分けの K の順は K-022（YGO-151）→ K-023（このチケット）→ K-024（子 D）。

## 依存
- 前に要るチケット: —
- FR-128〜FR-131 と M1 に入れることは済んでいる（ADR-0113）。このチケットはそれを前提に ADR を書くだけで、ほかのチケットの完了を待たない。

## 前に要らない関係
- 子 A・子 F・R-092 の対応・親は、このチケットの ADR を使うので、このチケットを待つ側で、このチケットの前には要らない。

## 範囲
ADR の置き換えだけの変更にする（ADR の置き換えと別の作業を 1 つのチケットに入れない決まり）。
- ADR-0009 を丸ごと置き換える ADR を 1 つ足す（題は 40 字まで、状態は `採用`）。中身:
  - ADR-0009 の残る決定（TypeScript・Fastify・React と Vite）をそのまま移す。
  - MVP の後に WebView 構成でアプリ化する方針と理由。技術は Capacitor を第一候補とする。同じレポジトリに置き、iOS が先で Android も視野、ストアには出さない。
  - 出どころとして WAL-01（マスターが壁打ちで採用）と、MVP の範囲（スマホのブラウザで使える形とネイティブ化を見据えたリファクタリングは MVP に入り、ネイティブアプリとストアへの配布は MVP の外）。
  - `.ai/brief.md` の本文の更新は、マスターがジョブの外で行う作業であること。
- ADR-0009 の状態を `置き換え（→ NNNN）` の 1 行にする。
- ADR-0009 を指す文書（`.ai/architecture.md`・`.ai/api.md`・`.ai/environment.md`・`.ai/roadmap.md`・`.ai/INDEX.md`・`.ai/deploy/readiness.md` と ADR-0009 の決定を引く ADR）の参照を、範囲を変えない参照の直しとして同じ変更で新しい ADR に向ける。`.ai/mvp.md` には ADR-0009 の参照がないので、この変更では `.ai/mvp.md` を変えない（`.ai/mvp.md` の置き換えた ADR の参照（F-02 の行の ADR-0090）は子 D の YGO-165 が直す）。
- R-092 の対応（YGO-153）の受け入れ確認を同じ変更で満たし、YGO-153 を `状態: done` にする（YGO-153 の依存の節のとおり。YGO-149 の「起票の理由」の行から新しい ADR を指す）。
- このチケットの `.ai/roadmap.md` §4 の「M1 の FR のチケット」の表の行（YGO-151 が置いた）は変えない。
- このチケットを `状態: done` にする。

## 直さないところと理由
- ADR-0090 の置き換え（K-024）: 子 D（YGO-165）。
- `.ai/brief-map.md` と `.ai/roadmap.md` の MVP の範囲の文: 子 A（YGO-162）。
- `.ai/mvp.md` (b) の FR-128〜FR-131 と状態の行: 子 B（YGO-163）。
- `.ai/brief.md`: ジョブが変えないファイル（CLAUDE.md）。
- 新しい OQ・要回答は 0 件（マスターの採用はすでにある。技術の選択はこの ADR で決める）。
- `.ai/` の外の注記（`scripts/check.sh` の 6 の段と `src/app.ts`）に残る `ADR-0009`: この変更は `.ai/` の外を変えないので、G-107（M2）で直す。
- WebView のアプリでの配達の通知の手段（WebView の中では Web Push を受けられないことがある）: 今の M の外の設計の細部なので ADR にせず、G-108（MVP の後）の暫定に置く。
- 置き換え済みの ADR（ADR-0025・ADR-0104・ADR-0105）の中の ADR-0009 の参照: 置き換えた時点の経緯の記録で、今の決定を指さないので直さない。

## 置いたもの
- ADR-0115（`.ai/adr/0115-typescript-fastify-react-webview-app.md`、状態: 採用）。ADR-0009 は `置き換え（→ 0115）`。
- ADR-0009 を今の決定として指していた参照（`architecture.md`・`api.md`・`environment.md`・`roadmap.md`・`INDEX.md`・`deploy/readiness.md`・`adr/README.md`、ADR-0011・0014・0076・0109・0113）を ADR-0115 に直した。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-164 K-023 ADR-0009 を WebView のアプリ化の方針を含む ADR で置き換える（YGO-149 の子 C）`・`状態: done`・`M: M1`・`種類: 決定`。
2. ADR-0009 を置き換える ADR が `.ai/adr/` に 1 つあり、状態の行が `- 状態: 採用`。本文に TypeScript・Fastify・React と Vite の決定、MVP の後に WebView 構成でアプリ化する方針（Capacitor が第一候補・同じレポジトリ・iOS が先で Android も視野・ストアには出さない）、`WAL-01`、ネイティブアプリとストアへの配布が MVP の外であること、`.ai/brief.md` の更新はマスターがジョブの外で行うことがある。
3. ADR-0009 の状態の行が `- 状態: 置き換え（→ NNNN）`（NNNN は 2 の ADR の番号）の 1 行。
4. `.ai/adr/` の外の `.ai/` の文書（`.ai/status.md`・`.ai/triage.md`・`.ai/reviews/`・`.ai/retros.md`・チケットを除く）に、ADR-0009 を今の決定として指す参照が残らない。
5. YGO-153 が `状態: done` で、その受け入れ確認を満たしている。
6. `.ai/roadmap.md` §4 の「M1 の FR のチケット」の表に `| YGO-164 |` で始まる行が 1 つあり、前に要るチケットの列が `—`。
7. `.ai/brief.md` がこの変更で変わっていない。
8. `.ai/mvp.md` がこの変更で変わっていない（ADR-0009 の参照がないため）。
9. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
