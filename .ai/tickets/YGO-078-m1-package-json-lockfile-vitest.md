# YGO-078 G-082 M1 の package.json とロックファイルで Vitest を動かす
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
YGO-062 が作ったテストの土台（`scripts/prepare.sh`・`check.sh` の Node.js とロックファイルの段と Vitest の段・`vitest.config.ts`・TC-033 のテスト）に、
`package.json` とロックファイルを入れて、`check.sh` から Vitest を実際に動かし、JUnit XML を `test-results/junit.xml` に書かせる。
YGO-062 から分けた理由は、YGO-062 の「分けた理由」の節に書いた（ADR-0106 の D2）。
`.ai/gaps.md` の G-082（YGO-078 の出し直しと R-074 の書き直し）も、ADR-0109 の D8・D11 によりこのチケットで追う。

## 依存
- 前に要るチケット: YGO-062（`.ai/roadmap.md` §4 の表の列と同じ）
- YGO-062（`.ai/tickets/YGO-062-m1-test-harness.md`）が `状態: done`。
- 実装のジョブで `sh scripts/check.sh` が動くこと。ロックファイルの扱いは ADR-0106 の D1〜D3（`.ai/environment.md` §5 の「ジョブがコマンドを動かす権限」）。実装のジョブは npm を動かさないので、YGO-088（G-080 の権限の確かめ）を待たない。YGO-088 はこの変更で取り下げた。
- CI の定義（秘書の `check.yml`）の `sh scripts/prepare.sh` の段は秘書が置く（ADR-0109 の D2・G-079）。このチケットは段ができるのを待たない。

## 確かめた事実
- 前の試行（ブランチ `secretary/20261129-44b8e6`）の `package.json`・`package-lock.json` は、このブランチの元のコミットになかった（git で比べた）。
- 入れた版（計画の段階で `npm view` で確かめた今の安定版）: `dependencies` に fastify 5.12.8、`devDependencies` に @types/node 26.6.11・typescript 7.0.2・vitest 5.1.2。どれも `^`・`~` なし。`engines.node` は `26.x`。`name: "yuguregaoka"`・`version: "0.0.0"`・`private: true`・`"type": "module"`・`scripts.test: "vitest run"`。`author`・`repository`・`license` は書かない `[assumed]`。
- ロックファイル: ADR-0106 の D1 のとおり、`package.json` を書いたあと、この変更の中で D1 のコマンド（`npm install --package-lock-only --ignore-scripts`。`--no-audit --no-fund` を付けた）で `package-lock.json` を作り、`package.json` と同じ変更に入れた。手で書いていない（D2）。そのあと検証の前に `sh scripts/prepare.sh` が `npm ci` で `node_modules/` を入れた。
- 実装のジョブで動かしたのは `sh scripts/check.sh` で、`npm`・`node`・`sh scripts/prepare.sh` を直接動かすことは拒まれた。
- 受け入れ確認ごとの状態:
  - 2: `sh scripts/prepare.sh` のあと、実装のジョブで `sh scripts/check.sh` を動かし、Vitest 5.1.2 で 1 ファイル・1 テストが通り、終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` ができた。
  - 3: その XML の `testcase` は 1 つで、名前は `TC-033 ルートの一覧に OAuth と WebAuthn の経路がない（FR-092）`。`skipped`・`failure`・`error` の要素はない（XML を検索して確かめた）。
  - 5: `package.json` の版はどれも `^`・`~` なし。`package-lock.json` の `name` は `yuguregaoka`、`lockfileVersion` は 3、`packages[""]` の依存と版は `package.json` と同じ。`resolved` は 133 件で、133 件すべてが `https://registry.npmjs.org/` で始まる。`"/` で始まる値は 0 件（ファイルを検索して数えた）。
  - 10: TC-033 のテストを `test.skip` にして `sh scripts/check.sh` を動かすと、Vitest は 1 skipped で、終了コード 1 で「test-results/junit.xml に skip か todo のテストがある（通っていないと数える）」と出た。戻した。
  - 8: `check.sh` の側は、`package-lock.json` がないと終了コード 1 で「package-lock.json がない」と出た。`prepare.sh` の側は、`check.sh` に足した段（一時ディレクトリに `prepare.sh` と `package.json` だけを置いて動かす。npm に届く前に止まるのでネットワークなし）で確かめる。今の `prepare.sh` で段が通り、`prepare.sh` のロックファイルのないときの `exit 1` を一時に `exit 0` にすると、`check.sh` は終了コード 1 で「scripts/prepare.sh が package-lock.json のないときに止まらない（ADR-0106 の D3）」と出た。戻した。
  - 7: `engines.node` を `25.x` にすると、終了コード 1 で「node の主版が 26 で engines.node の 25 と違う: 検証の環境に Node.js 25 を入れる」と出た。戻した。
  - 4: `node_modules/` がない状態（依存の名前を並べただけの一時のロックファイルを置いた）で動かすと、終了コード 1 で「node_modules/ がない: 先に sh scripts/prepare.sh を動かす」と出た。一時のロックファイルは本物に置き換わった。
  - 9: ファイルを動かせないので、`check.sh` の t078 の段のパス `scripts/prepare.sh` を一時にないファイルの名前へ書き換え、このチケットが done の状態で動かすと、終了コード 1 で「done なのに … がない」と出た。戻した。
  - 1・6・11・12・13・14: ファイルを読んで確かめた（6 は `environment.md` §3.1 の 26 と同じ。11 は `.github/` を変えていない）。
- 最後に元の状態で `sh scripts/check.sh` が `check: ok` で終わり、`git status` に `node_modules/` と `test-results/` は出ない（`.gitignore`）。

## 31d9315 の見直しの指摘
- この変更の指示にも見直しの原文は渡されていない。

## 範囲
- `package.json` を手で書く: `private: true`・`"type": "module"`・`"engines": {"node": "26.x"}`（主版は `.ai/environment.md` §3.1）。
  `dependencies` に `fastify`、`devDependencies` に `vitest`・`typescript`・`@types/node`。どの版も `^`・`~` を付けない固定の版で、実装の時点の安定版にし、`@types/node` は主版 26 のものにする `[assumed]`。`author`・`repository`・`license` は書かない `[assumed]`。
- ロックファイル: 手で書かない。ADR-0106 の D1 のコマンドで、`package.json` を書いたあと同じ変更の中で作り、`package.json` と同じ変更に入れる。できたファイルに絶対パスと非公開のレジストリの URL がないことを確かめる。
- `sh scripts/prepare.sh` のあと、実装のジョブで `sh scripts/check.sh` を動かし、下の受け入れ確認を 1 つずつ確かめる。失敗するはずの状態は、確かめたら元に戻す。`prepare.sh` の失敗の形（受け入れ確認 8）は、`check.sh` に足す段で確かめる（ネットワークなし）。
- YGO-088 を `.ai/gaps.md` の冒頭の形で取り下げ、YGO-072・YGO-076 の依存と再開の条件から YGO-088 と G-080 を待つ文を消す（G-080 がこの変更で閉じ、YGO-088 の仕事がなくなるため）。
- `.ai/environment.md`（§3.1 の `engines` の行・§5 の「ジョブがコマンドを動かす権限」・「マスターが用意するもの」の表の npm（ジョブ）の待つチケット）と `.ai/gaps.md` の G-080 を、入れたあとの状態に書き直す。
- R-074（G-082）: 「31d9315 の見直しの指摘」の節の推測の部分を消すことは済んだ（変更 20261128-3fb8cc）。残るのは、見直しの原文が指示に渡されたときに、それだけをその節に書くこと `[assumed]`。
- `.ai/gaps.md` の G-082 の行を、閉じる条件（G-080 が閉じ、このチケットが `状態: done`）を満たした変更で閉じる（理由の列に済んだことと「残りはない」、出どころの列に `（YGO-078）`）。

## 直さないところと理由
- CI の定義（`.github/`）: ジョブが書いてよい範囲の外（CLAUDE.md）。CI の定義に `prepare.sh` の段があることは、どのチケットの受け入れ確認にも入れず `.ai/gaps.md` の G-079 で追う（ADR-0109 の D4）。CI が緑かは M1 の達成の確認で見る。
- `package.json` がないときにテストを飛ばす問題: YGO-072。
- 使い捨ての PostgreSQL: YGO-076。依存を足すたびにロックファイルを直す決定: ADR-0106（YGO-075）。
- `.ai/status.md`: 秘書が書く。
- 新しい OQ・新しい ADR は 0 件（ロックファイルは ADR-0106 の D1〜D3 のまま、CI の順は ADR-0109、道具の用意は OQ-086 の決定で決まっている）。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-078 G-082 M1 の package.json とロックファイルで Vitest を動かす`・`状態: done`・`M: M1`。
2. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` が終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` ができる。
3. その XML に、名前に `TC-033` を含む `testcase` がちょうど 1 つあり、その中に `skipped`・`failure`・`error` の要素がない。
4. `node_modules/` がない状態で `sh scripts/check.sh` を動かすと、終了コードが 0 でなく、`prepare.sh` を動かすよう出す。
5. `package.json` の `dependencies` に `fastify`、`devDependencies` に `vitest`・`typescript`・`@types/node` があり、どの版にも `^`・`~` が付いていない。`package-lock.json` があり、中に絶対パス（`"/` で始まる値）と `registry.npmjs.org` 以外のレジストリの URL がない。
6. `package.json` の `engines.node` の主版と、`.ai/environment.md` §3.1 の Node.js の行の主版が同じ。
7. `package.json` の `engines.node` を別の主版にした状態で `sh scripts/check.sh` が終了コード 0 以外で終わり、要る主版と「検証の環境に Node.js」を含む文を出す。
8. `package-lock.json` を消した状態で `sh scripts/prepare.sh` と `sh scripts/check.sh` がどちらも終了コード 0 以外で終わる（ADR-0106 の D3）。
9. このチケットが `状態: done` のとき、`scripts/prepare.sh` を消した状態で `sh scripts/check.sh` が終了コード 0 以外で終わる（YGO-072 のあとは、チケットの名前に依らない G-083 の段が同じ事実を確かめる）。
10. TC-033 のテストを `test.skip` にした状態で `sh scripts/check.sh` が終了コード 0 以外で終わる。
11. この変更で `.github/` の下のファイルを足していない・変えていない。
12. `.ai/environment.md` の「マスターが用意するもの」の表の npm（ジョブ）の行の待つチケットが `—` で、§5 の「ジョブがコマンドを動かす権限」に、ジョブで npm が拒まれているという文が残っていない。`.ai/gaps.md` の G-080 の行が閉じた形（残りはない）になっている。
13. このチケットの「31d9315 の見直しの指摘」の節に、「指示からの推測」「と考えられる」という推測の文がなく、書かれている指摘の中身は指示に渡された見直しの原文だけである（R-074）。
14. `.ai/gaps.md` の G-082 の行の理由の列に「残りはない」があり、出どころの列に `（YGO-078）` がある。
