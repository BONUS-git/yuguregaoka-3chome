# YGO-078 G-082 M1 の package.json とロックファイルで Vitest を動かす
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
YGO-062 が作ったテストの土台（`scripts/prepare.sh`・`check.sh` の Node.js とロックファイルの段と Vitest の段・`vitest.config.ts`・TC-033 のテスト）に、
`package.json` とロックファイルを入れて、`check.sh` から Vitest を実際に動かし、JUnit XML を `test-results/junit.xml` に書かせる。
YGO-062 から分けた理由は、YGO-062 の「分けた理由」の節に書いた。
`.ai/gaps.md` の G-082（YGO-078 の出し直しと R-074 の書き直し）も、ADR-0109 の D8・D11 によりこのチケットで追う。

## 依存
- YGO-062（`.ai/tickets/YGO-062-m1-test-harness.md`）が `状態: done`。
- ロックファイルは、実装のあとに秘書が作ってこの変更に入れる（ADR-0110 の D1）。実装のジョブに npm を許すことを確かめる YGO-088 は待たない（ADR-0110 で取り下げた）。
- CI の定義（秘書の `check.yml`）の `sh scripts/prepare.sh` の段は秘書が置く（ADR-0109 の D2・G-079）。このチケットは段ができるのを待たない。

## 確かめた事実（変更 20261129-44b8e6 の時点）
- 足したもの: レポジトリの根の `package.json`（`name: "yuguregaoka"`・`version: "0.0.0"`・`private: true`・`"type": "module"`・`engines.node: "26.x"`・`scripts.test: "vitest run"`。`dependencies` に `fastify` 5.12.8、`devDependencies` に `@types/node` 26.6.11・`typescript` 7.0.2・`vitest` 5.1.2。どの版にも `^`・`~` はない）と、秘書が `npm install --package-lock-only --ignore-scripts --no-audit --no-fund` で作った `package-lock.json`（`lockfileVersion: 3`。ADR-0110 の D1）。
- `check.sh` に足した段: `prepare.sh` と `package.json` だけを置いた一時ディレクトリで `prepare.sh` を動かし、ロックファイルを作らずに終了コード 0 以外で「package-lock.json がない」と出して止まることを毎回確かめる（ADR-0110 の D3。ネットワークは使わない）。`scripts/prepare.sh` がないときもこの段で止まる。
- すでにあり、中身を変えていないもの: `scripts/prepare.sh`（`npm ci --no-audit --no-fund`。この変更ではコメントと出力の文の ADR の参照だけを ADR-0110 に直した）・`vitest.config.ts`・`.gitignore`（`node_modules/` と `test-results/`）・`test/test_TC_033_no_oauth_webauthn_routes.test.ts`（TC-033、FR-092）。
- 実装のジョブで動いたのは `sh scripts/check.sh` だけで、`sh scripts/prepare.sh`・npm・ファイルを動かす `mv` は拒まれた（`Permission to use Bash has been denied because Claude Code is running in don't ask mode.`）。`node_modules/` は秘書の準備の段階が入れたもの。
- 受け入れ確認 2・3: `sh scripts/check.sh` は終了コード 0 で `check: ok` で終わった（Vitest 5.1.2、1 file・1 test passed）。`test-results/junit.xml` の `testcase` は 1 つで、名前は `TC-033 ルートの一覧に OAuth と WebAuthn の経路がない（FR-092）`。`testsuites` と `testsuite` は `failures="0" errors="0"`、`testsuite` は `skipped="0"` で、`skipped`・`failure`・`error` の要素はない。
- 受け入れ確認 4: `check.sh` の `[ -d node_modules ]` を一時的に実在しない名前にして動かすと、終了コード 1 で `node_modules/ がない: 先に sh scripts/prepare.sh を動かす` と出した（`node_modules/` を動かすのは拒まれたため。戻したあと `check: ok`）。
- 受け入れ確認 5: `package-lock.json` の `resolved` は 133 件で、どれも `https://registry.npmjs.org/` で始まる。`"/` で始まる値はない。ほかの URL は `funding` の寄付の案内（`github.com/sponsors` など）だけで、レジストリではない。
- 受け入れ確認 7: `package.json` の `engines.node` を `24.x` にして動かすと、終了コード 1 で `node の主版が 26 で engines.node の 24 と違う: 検証の環境に Node.js 24 を入れる` と出した（戻した）。
- 受け入れ確認 8: `check.sh` の側は、`[ -e package-lock.json ]` を一時的に実在しない名前にして動かすと、終了コード 1 で `package-lock.json がない: 依存を変える変更の中でロックファイルを作ってコミットする（ADR-0110）` と出した（戻した）。`prepare.sh` の側は、足した段が毎回、ロックファイルのない一時ディレクトリで `prepare.sh` が終了コード 0 以外で止まりロックファイルを作らないことを確かめて通った。`prepare.sh` の止まる行を一時的に `exit 0` にすると、`check.sh` は終了コード 1 で `prepare.sh が package-lock.json のないときに終了コード 0 で終わった（ADR-0110 の D3）` と出した（戻した）。
- 受け入れ確認 9: t078 の段の `scripts/prepare.sh` を一時的に実在しない名前にして動かすと、終了コード 1 で `.ai/tickets/YGO-078-m1-package-json-lockfile-vitest.md は done なのに scripts/prepare.sh.absent がない` と出した（戻した）。足した段も `scripts/prepare.sh` がないと止まる。
- 受け入れ確認 10: TC-033 のテストを `test.skip` にして動かすと、Vitest は `1 skipped` で、`check.sh` は終了コード 1 で `test-results/junit.xml に skip か todo のテストがある（通っていないと数える）` と出した（戻した）。
- 一時的な書き換えはどれも戻し、最後の `sh scripts/check.sh` は `check: ok` で終わった。

## 31d9315 の見直しの指摘
- この変更の指示にも見直しの原文は渡されていない。

## 範囲
- `package.json` を手で書く: `private: true`・`"type": "module"`・`"engines": {"node": "26.x"}`（主版は `.ai/environment.md` §3.1）。
  `dependencies` に `fastify`、`devDependencies` に `vitest`・`typescript`・`@types/node`。どの版も `^`・`~` を付けない固定の版にし、`@types/node` は主版 26 のものにする `[assumed]`。`author`・`repository`・`license` は書かない `[assumed]`。
- ロックファイル: 実装のあとに秘書が ADR-0110 の D1 のコマンドで作り、この変更に入れる（手で書かない）。
- 担い手を秘書にする決定の ADR（ADR-0110。ADR-0106 を置き換える）。YGO-088 の取り下げ。
- `check.sh` に、`prepare.sh` がロックファイルのないときに止まることを確かめる段を足す。
- `.ai/environment.md`・`.ai/gaps.md` の G-080 と G-082・`.ai/deploy/readiness.md` §4・`.ai/roadmap.md` と YGO-078 を待つチケットの依存の節を、入れたあとの状態に書き直す。

## 直さないところと理由
- CI の定義（`.github/`）: ジョブが書いてよい範囲の外（CLAUDE.md）。CI の定義に `prepare.sh` の段があることは `.ai/gaps.md` の G-079 で追う（ADR-0109 の D4）。CI が緑かは M1 の達成の確認で見る。
- `package.json` がないときにテストを飛ばす問題: YGO-072。
- 使い捨ての PostgreSQL: YGO-076。
- `.ai/status.md`: 秘書が書く。
- 新しい OQ は 0 件。新しい ADR は 1 件（ADR-0110）。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-078 G-082 M1 の package.json とロックファイルで Vitest を動かす`・`状態: done`・`M: M1`。
2. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` が終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` ができる。
3. その XML に、名前に `TC-033` を含む `testcase` がちょうど 1 つあり、その中に `skipped`・`failure`・`error` の要素がない。
4. `node_modules/` がない状態で `sh scripts/check.sh` を動かすと、終了コードが 0 でなく、`prepare.sh` を動かすよう出す。
5. `package.json` の `dependencies` に `fastify`、`devDependencies` に `vitest`・`typescript`・`@types/node` があり、どの版にも `^`・`~` が付いていない。`package-lock.json` があり、中に絶対パス（`"/` で始まる値）と `registry.npmjs.org` 以外のレジストリの URL がない。
6. `package.json` の `engines.node` の主版と、`.ai/environment.md` §3.1 の Node.js の行の主版が同じ。
7. `package.json` の `engines.node` を別の主版にした状態で `sh scripts/check.sh` が終了コード 0 以外で終わり、要る主版と「検証の環境に Node.js」を含む文を出す。
8. `package-lock.json` を消した状態で `sh scripts/prepare.sh` と `sh scripts/check.sh` がどちらも終了コード 0 以外で終わる（ADR-0110 の D3）。
9. このチケットが `状態: done` のとき、`scripts/prepare.sh` を消した状態で `sh scripts/check.sh` が終了コード 0 以外で終わる。
10. TC-033 のテストを `test.skip` にした状態で `sh scripts/check.sh` が終了コード 0 以外で終わる。
11. この変更で `.github/` の下のファイルを足していない・変えていない。
12. `.ai/environment.md` の「マスターが用意するもの」の表の npm（ジョブ）の行の待つチケットが `—` で、§5 の「ジョブがコマンドを動かす権限」に、ジョブで npm が拒まれているために止まっているという文が残っていない。`.ai/gaps.md` の G-080 の行が閉じた形（残りはない）になっている。
13. このチケットの「31d9315 の見直しの指摘」の節に、「指示からの推測」「と考えられる」という推測の文がなく、書かれている指摘の中身は指示に渡された見直しの原文だけである（R-074）。
14. `.ai/gaps.md` の G-082 の行の理由の列に「残りはない」があり、出どころの列に `（YGO-078）` がある。
15. ADR-0106 の状態が `置き換え（→ 0110）` で、ADR-0110 の状態が `採用`。`.ai/environment.md`・`scripts/` に `ADR-0106` の参照が残っていない。
