# YGO-131 M1 C1 の部品のテストの道具（React・Vite・Testing Library・jsdom）
状態: done
M: M1
種類: 基盤構築

## 目的
目標の受け入れ条件 1 を進める。YGO-107（R-082）で切った、クライアントの道具のチケット。
ADR-0009 でクライアントは React + Vite、部品のテストは Vitest + Testing Library と決まっているが、`package.json` に React・Vite・DOM のテスト環境がない。M1 の部品の TC 8 件（TC-044・TC-051〜TC-055・TC-062・TC-065）を動かすための道具だけを入れ、`sh scripts/check.sh` から `.tsx` の部品のテストが動くようにする。機能の画面は作らない（道具の追加と機能の実装を分ける決まり、L-007）。

## 依存
- 前に要るチケット（どれも `状態: done`）: YGO-062（テストの土台）・YGO-078（`package.json` とロックファイル）。
- 全体の順は `.ai/roadmap.md` §4「M1 の FR のチケット」の表のとおり。

## 前に要らない関係
- このチケットを待つチケット: YGO-132〜YGO-136（部品の TC の画面）。

## 範囲
- `package.json`（版はどれも `^`・`~` なしで固定）:
  - `dependencies` に `react`・`react-dom`。
  - `devDependencies` に `vite`・`@vitejs/plugin-react`・`@testing-library/react`・`@testing-library/dom`・`@testing-library/user-event`・`jsdom`・`@types/react`・`@types/react-dom`。
  - DOM のテスト環境は jsdom にする `[assumed]`（Testing Library の既定の例と同じで、TC が使う `<img>`・キーボードの操作・貼り付けの事象を備える）。
- ロックファイル: ADR-0106 の D1 のとおり、`package.json` を書いたあと、同じ変更の中で `npm install --package-lock-only --ignore-scripts` を 1 回試し、できた `package-lock.json` を同じ変更に入れる。作れなければ D2 のとおり、止まった段と出たエラーの行をこのチケットの「確かめた事実」に書き、このチケットを `open` のまま残す。
- `scripts/prepare.sh`: 変えない（D3。ロックファイルを作らず、ロックファイルがあるときは `npm ci` だけ）。変えなくてよいことを確かめ、「確かめた事実」に書く。
- `vitest.config.ts`: `test.projects` で 2 つの環境に分ける `[assumed]`:
  - `server`: `test/**/*.test.ts` を `node` の環境で動かす。
  - `client`: `test/**/*.test.tsx` を `jsdom` の環境で、`@vitejs/plugin-react` を通して動かす。
  - どちらも `test/setup.ts`（外への接続を失敗させる準備）を読み、`client` は加えて `test/setup-dom.ts`（Testing Library の片付け）を読む。JUnit XML の出力先 `test-results/junit.xml`・`allowOnly: false`・`passWithNoTests: false` は今のまま。
- `scripts/check.sh`: テストがあるかの判定（`find test -type f -name '*.test.ts'`）で `*.test.tsx` も数える。`test/sh/test_TC_066_check_requires_package_json.sh` に「`test/` に `*.test.tsx` だけがあり `package.json` がないと `check.sh` が止まる」の場合を足す。
- 部品の TC の TC-076（NFR-063、部品。行は `.ai/tests/test-plan.md` にあり、YGO-131 が受け持つ）のテストを書く「`.tsx` のテストが jsdom で動き、React の部品を描いて Testing Library で読め、差し替えた `fetch` で動かせ、外への接続は失敗のまま」。テストは `test/test_TC_076_client_component_harness.test.tsx` で、テストのファイルの中の小さな部品だけを使い、画面を作らない（部品だけを確かめるテストには、確かめない TC の番号を付けず、部品の TC を足す決まり）。
- 実装するときに直す文書:
  - `.ai/tests/test-plan.md`: TC-066 の行に `*.test.tsx` の場合を足す（TC-076 の行・冒頭の「対象」・土台のチケットが書く TC の文はすでにある）。
  - `.ai/environment.md` §4.1 の 6: C1 のコードは `src/client/` に置き、部品のテストは `test/**/*.test.tsx` を jsdom で動かすことを書く `[assumed]`。

## 直さないところと理由
- 画面の部品と TC-044・TC-051〜TC-055・TC-062・TC-065: YGO-132〜YGO-136。
- Vite の開発サーバの起動のコマンドと本番の組み立て（`vite build`・web から静的なファイルを配ること）: M1 の TC はどれも確かめないので、このチケットに入れない `[assumed]`。使う TC のチケットを切るときに扱う（`.ai/roadmap.md` §4 の M0 の残り）。
- `.github/`・`.ai/status.md`: ジョブは書かない（CLAUDE.md）。
- 新しい OQ・要回答は 0 件（ADR-0009 で決まった道具の細部）。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-131 M1 C1 の部品のテストの道具（React・Vite・Testing Library・jsdom）`・`状態: done`・`M: M1`・`種類: 基盤構築`。
2. `package.json` に `react`・`react-dom`・`vite`・`@vitejs/plugin-react`・`@testing-library/react`・`@testing-library/dom`・`@testing-library/user-event`・`jsdom`・`@types/react`・`@types/react-dom` の 10 件があり、どの版にも `^`・`~` がなく、どれも `package-lock.json` にある。
3. ロックファイルの扱いが ADR-0106 の D1〜D3 に従う: `package-lock.json` が `package.json` と同じ変更に入っている（D1）か、作れなかった段とエラーの行がこのチケットにあり `状態: open` のまま（D2）。`scripts/prepare.sh` はこの変更で変わっていない（D3）。
4. `vitest.config.ts` に `node` の環境で `*.test.ts` を、`jsdom` の環境で `*.test.tsx` を動かす 2 つの設定があり、どちらも `test/setup.ts` を読む。
5. `src/` に `.tsx` のファイルがない（画面を作らない）。
6. `.ai/tests/test-plan.md` に TC-076 の行（種類「部品」）がある。
7. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-076` を含む `testcase` が passed、`test-results/sh/` の TC-066 の結果に `*.test.tsx` の場合の `testcase` が passed で、`skipped` がない。

## 確かめた事実
- ロックファイル（D1）: `package-lock.json` が `package.json` と同じ変更に入っている。ルートの依存に 10 件がすべてあり、版は `package.json` と同じ（手で書いていない）。
- 版（固定）: `react`・`react-dom` 19.1.0、`@testing-library/react` 16.3.0、`@testing-library/dom` 10.4.0、`@testing-library/user-event` 14.6.1、`jsdom` 26.1.0、`@types/react`・`@types/react-dom` 19.1.2、`@vitejs/plugin-react` 6.0.0、`vite` 8.4.0。peer はロックファイルで満たされている（`@vitejs/plugin-react` の `vite ^8.0.0`、vitest 5.1.2 の `vite ^6.4.0 || ^7.0.0 || ^8.0.0`、`@testing-library/react` の `react`・`react-dom`・`@types/react*` `^18.0.0 || ^19.0.0`）。
- `scripts/prepare.sh` は変えていない（D3）。ロックファイルがあるときは `npm ci` でロックファイルのとおりにすべての依存を入れるので、足した道具もそのまま入る。
- `.gitignore` は変えていない。`test-results/` と `node_modules/` はすでにある。
- `sh scripts/check.sh` は `check: ok` で終わった。`test-results/junit.xml` は tests=299・failures=0・errors=0 で、名前に `TC-076` を含む testcase 3 件が通っている。`test-results/sh/test_TC_066_check_requires_package_json.xml` で「TC-066 test/ に *.test.tsx だけがあり package.json がないと check.sh が止まる」が通っている。`test-results/` のどの結果にも `<skipped`・`<failure` はない。
- `src/` に `.tsx` のファイルはない（画面は作っていない）。
- ADR-0009・ADR-0052・ADR-0106 を読み、この変更と食い違わないことを確かめた（変えない）。
