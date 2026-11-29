# YGO-072 R-067 G-083 package.json がないと check.sh がテストを飛ばして通る
状態: open
M: M1

## 目的
`reviews/0004-phase-evaluation-2026-11-27.md` の R-067（区別: 中、評価の ID: E-021）を直す。
`scripts/check.sh` の 1 の段（Node.js とロックファイル）と 6 の段（Vitest）は `if [ -e package.json ]` で飛ばすので、`test/` にテストがあっても `package.json` がなければ `check: ok` になる。確かめる相手があるのに飛ばす組み合わせを、失敗にする。
あわせて `.ai/gaps.md` の G-083（R-076。`check.sh` のチケットの名前に依る段）を、ADR-0109 の D8・D12 によりこのチケットで追う。

## 依存
- 前提: YGO-078（`.ai/tickets/YGO-078-m1-package-json-lockfile-vitest.md`。`package.json` とロックファイル。YGO-062 から分けた）が `状態: done`、または同じ変更で `package.json` を入れること。どちらも満たさない間は、このチケットの指示を出さない `[assumed]`。
- 順: YGO-078 → このチケット。YGO-078 は `状態: done` で、`package.json`・`package-lock.json` がある（変更 20261129-44b8e6）ので、前提は満たした。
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

## 確かめた事実（変更 20261129-44b8e6 の時点）
- YGO-078 は `状態: done`。`package.json`・`package-lock.json` があり、`sh scripts/check.sh` は Vitest を動かして `test-results/junit.xml` を書き、`check: ok` で終わる（YGO-078 の「確かめた事実」）。依存の節の前提は満たした。
- 範囲はまだ済んでいない: `scripts/check.sh` に、テストかコードがあり `package.json` がないときに止める段はなく、`test/sh/` もない。チケットの名前に依る段（t062・t078・t072）は残り、`.ai/tickets/` を含む行がある。受け入れ確認 1・2・4・5・6 は満たしていない（3 は満たす）。行番号は、出すときに確かめ直す。

## 作り方 `[assumed]`
- 出すときの作り方:
  1. 判定: `scripts/check.sh` の 1 の段の前に、`test/` の下に `*.test.ts` が 1 つ以上あるか `src/` があり、`package.json` がないとき、`package.json がないためテストを動かせない（YGO-078）` と出して `exit 1` する段を足す。注記に `YGO-072` と `R-067` を書く。テストもコードもないときは、今の扱いのまま（この段では止めない）。
  2. テスト: `test/sh/test_TC_NNN_check_requires_package_json.sh`。TC の番号は、再開のときに `.ai/tests/test-plan.md` に TC を足して決める。`mktemp -d` で作った一時ディレクトリに `check.sh` を写して子のプロセスで動かし、3 つの組み合わせを確かめる: テストがあり `package.json` がない（0 以外）／`src/` があり `package.json` がない（0 以外）／どちらもない（この段では止まらない）。
  3. テストの結果と動かし方: 結果は `test-results/sh-junit.xml` に JUnit XML で書く。6 の段の `rm -rf test-results` より後に `check.sh` から動かし、ネットワークは使わない。
  4. G-083: 受け入れ確認 4 の段を入れ、t062・t078・t072 の段を消す。
  5. 本物の木で通す: テストは一時ディレクトリで組み合わせを試すが、それだけで終えない。段を入れたあと、レポジトリの作業ツリーそのもので `sh scripts/check.sh` を動かし、`check: ok`・終了コード 0 を確かめてから終える。
  6. 文書: 同じ変更で `.ai/environment.md`（§4.1 の段の一覧）・`.ai/tests/test-plan.md`・`.ai/gaps.md` の G-083 の行をそろえ、このチケットを `状態: done` にする。
