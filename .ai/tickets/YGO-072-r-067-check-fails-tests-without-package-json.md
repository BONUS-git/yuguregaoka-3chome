# YGO-072 R-067 G-083 package.json がないと check.sh がテストを飛ばして通る
状態: done
M: M1

## 目的
`reviews/0004-phase-evaluation-2026-11-27.md` の R-067（区別: 中、評価の ID: E-021）を直す。
`scripts/check.sh` の 1 の段（Node.js とロックファイル）と 6 の段（Vitest）は `if [ -e package.json ]` で飛ばすので、`test/` にテストがあっても `package.json` がなければ `check: ok` になる。確かめる相手があるのに飛ばす組み合わせを、失敗にする。
あわせて `.ai/gaps.md` の G-083（R-076。`check.sh` のチケットの名前に依る段）を、ADR-0109 の D8・D12 によりこのチケットで追う。

## 依存
- 前提: YGO-078（`.ai/tickets/YGO-078-m1-package-json-lockfile-vitest.md`。`package.json` とロックファイル。YGO-062 から分けた）が `状態: done`、または同じ変更で `package.json` を入れること。どちらも満たさない間は、このチケットの指示を出さない `[assumed]`。
- 順: YGO-078 → このチケット。YGO-078 は `状態: done`（`package.json`・`package-lock.json` がある）で、前提は満たしている。
- 理由: この段を入れると、`package.json` がない間は、それ以降のすべての変更で `check.sh` が失敗する。

## 範囲
- `scripts/check.sh`: `test/` の下に `*.test.ts` が 1 つ以上あるか `src/` があり、`package.json` がないときに、理由（`package.json` がないためテストを動かせない）を出して止まる段を足す。
- 段の注記に、YGO-072 と reviews/0004 の R-067 を書く。
- G-083: `scripts/check.sh` の t062・t078・t072 の段（特定のチケットが done ならファイルがある、という形の段）を、チケットの名前に依らない 1 つの段にまとめる。その段は、t062・t078・t072 の段が確かめていた事実をすべて確かめる: テスト（`test/` の `*.test.ts`）・コード（`src/` の `*.ts`）・道具（`scripts/prepare.sh`・`vitest.config.ts`・`package.json`）のどれかがあるなら、`package.json`・`package-lock.json`・`scripts/prepare.sh`・`vitest.config.ts`・`src/app.ts`・`test/test_TC_033_no_oauth_webauthn_routes.test.ts` がすべてあり、Vitest の段（6 の段）のあとで `test-results/junit.xml` がある `[assumed]`。`test-results/junit.xml` は Vitest が書くので、その確かめは Vitest の段のあとに置く。道具も条件に入れるので、`scripts/prepare.sh` だけを消しても段が失敗する（YGO-078 の受け入れ確認 9 と両立する）。注記に `G-083` と `R-076` を書く。
- `.ai/gaps.md` の G-083 の行を、この変更で閉じる（理由の列に済んだことと「残りはない」、出どころの列に `（YGO-072）`）。

## 直さないところ
- `package.json`・`package-lock.json` を作ること: YGO-078 で扱う。`scripts/prepare.sh` は YGO-062 で作った。
- 1 の段と 6 の段の中身（主版の確かめ・Vitest の結果の読み方）。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-072 R-067 G-083 package.json がないと check.sh がテストを飛ばして通る`・`状態: done`・`M: M1`。
2. `scripts/check.sh` に、「`test/` の `*.test.ts` か `src/` があり、`package.json` がない」を条件にして `exit 1` する段があり、その注記に `YGO-072` と `R-067` がある。テストもコードもないときは、この段で止まらない。
3. このチケットが done になった変更で、`package.json` がある（YGO-078 が `状態: done`、または同じ変更で `package.json` を入れた）。
4. `scripts/check.sh` に `.ai/tickets/` を含む行がない。テスト（`test/` の `*.test.ts`）・コード（`src/` の `*.ts`）・道具（`scripts/prepare.sh`・`vitest.config.ts`・`package.json`）のどれかがあるときに、`package.json`・`package-lock.json`・`scripts/prepare.sh`・`vitest.config.ts`・`src/app.ts`・`test/test_TC_033_no_oauth_webauthn_routes.test.ts`・`test-results/junit.xml` を確かめる段があり、その注記に `G-083` と `R-076` がある。`test-results/junit.xml` を確かめる行は、Vitest を動かす行より後にある。
5. `.ai/gaps.md` の G-083 の行の理由の列に「残りはない」があり、出どころの列に `（YGO-072）` がある。
6. `test/sh/` に、名前に TC の番号を入れたシェルのテストがあり、`scripts/check.sh` から動く。テストは 3 つの組み合わせ（`test/` の `*.test.ts` があり `package.json` がない → 0 以外／`src/` があり `package.json` がない → 0 以外／どちらもない → この段で止まらない）を確かめ、結果を JUnit XML で `test-results/` に書く。ネットワークを使わない。

## 満たした受け入れ確認
行の番号は、変更 20261130-daa722 の `scripts/check.sh` などで `grep -n` で確かめたもの。

1. このファイルの 1〜3 行目（変更 20261130-daa722）。
2. `scripts/check.sh` の 25〜32 行目（変更 20261130-daa722）。注記の 26 行目に `YGO-072` と `R-067`。条件は 8〜15 行目で決める `has_tests`（`test/` の `*.test.ts`）と `has_src`（`src/`）で、`package.json` がないとき 29 行目の文を出して 30 行目で `exit 1`。どちらもないときは止めない（TC-066 の 3 つ目）。
3. `package.json` と `package-lock.json` は YGO-078 の変更（コミット d499ad6、マージ d7d33f6）で入った。YGO-078 は `状態: done`。
4. `scripts/check.sh` の 189〜201 行目（土台のファイルの段。注記 190 行目に `G-083` と `R-076`。条件は 16〜23 行目の `has_src_ts`（`src/` の `*.ts`）・`has_tools` と `has_tests`）と、244〜250 行目（`test-results/junit.xml` の確かめ）。Vitest を動かす `npx --no-install vitest run` は 233 行目で、`test-results/junit.xml` の確かめはそれより後。t062・t078・t072 の段は消し、`grep -n '\.ai/tickets/' scripts/check.sh` は何も出さない（変更 20261130-daa722）。
5. `.ai/gaps.md` の 91 行目（G-083。理由の列に「残りはない」、出どころの列の末尾に `仕分け 20（YGO-072）`。変更 20261130-daa722）。
6. `test/sh/test_TC_066_check_requires_package_json.sh`（3 つの組み合わせ。一時ディレクトリに木を作り、写した `check.sh` を子のプロセスで動かす。ネットワークなし）。`scripts/check.sh` の 252〜262 行目が `test/sh/test_TC_*.sh` を動かし、`test-results/sh/<名前>.xml` の有無・testcase の有無・名前の TC-NNN を確かめる。TC-066 は `.ai/tests/test-plan.md` の 99 行目（変更 20261130-daa722）。

## 確かめ方の結果（変更 20261130-daa722）
- 本物の作業ツリー（`node_modules/` あり）で `sh scripts/check.sh` を動かし、Vitest の TC-033 が通り、`test_TC_066_check_requires_package_json: 3 件、失敗 0 件` と `check: ok` が出て終了コード 0 で終わった。
- `test-results/sh/test_TC_066_check_requires_package_json.xml` に `TC-066 …` の testcase が 3 つあり、`<failure>` はない。
- `grep -n '\.ai/tickets/' scripts/check.sh` は何も出さない（Grep の道具で確かめた）。
- 確かめていないこと: 本物の木で `package.json` や `scripts/prepare.sh` を一時に別名にして止まる形を見ることと、`sh test/sh/…` を単独で動かすことは、実装のジョブで Bash の権限が拒まれた（`Permission to use Bash has been denied because Claude Code is running in don't ask mode.`）ため行っていない。`package.json` がないときに止まる形は TC-066 が一時ディレクトリの木で確かめた。`scripts/prepare.sh` だけがないときの形は、189〜201 行目のコード（`has_tools` は `vitest.config.ts`・`package.json` でも 1 になり、`scripts/prepare.sh` がなければ 199 行目で `exit 1`）を読んで確かめたところまで。
