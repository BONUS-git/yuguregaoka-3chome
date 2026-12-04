# YGO-076 check.sh の使い捨ての PostgreSQL と主版 18 の確かめ
状態: done
M: M1

## 目的
目標の受け入れ条件 1（今の M の TC のテストがすべて `scripts/check.sh` で通り、CI が緑）を進める。
`.ai/environment.md` §4.1 の 4（使い捨ての PostgreSQL を起こす）・5（ひな型のデータベース）を `scripts/check.sh` に足し、DB を使う最初の TC（TC-005、YGO-103）を動かせるようにする。
YGO-073 で YGO-065 から分けた 2 枚目（道具の追加）。範囲は `check.sh` の DB の段と、テストが DB に繋ぐための道具（ドライバとテストの準備のコード）と、テストの準備で外への接続を失敗させること（`roadmap.md` A-07 の (4)・`tests/test-plan.md` の冒頭。M1 のすべての TC が前提にする）だけで、表（マイグレーション）と TC のテストは入れない。

## 依存
- 前に要るチケット: YGO-075・YGO-078（`.ai/roadmap.md` §4 の表の列と同じ）
- YGO-062（M1 のテストの土台）と YGO-078（`package.json` とロックファイル）が `状態: done` であること。`package.json`・`package-lock.json`・Vitest の段が `check.sh` で動くことを前提にする。
- 依存の順: YGO-075（ADR-0106）と YGO-078（`package.json` とロックファイル）→ **YGO-076（このチケット）** → YGO-103（`addresses`・`tenancies`）→ YGO-077（残りの 6 表）。
  - YGO-075 が `状態: done` であること。`pg`・`@types/pg` を足す変更でロックファイルを直す根拠は ADR-0106 の D1。YGO-075 の受け入れ確認は `.ai/` だけを見て、`scripts/` に `ADR-0103` がないことはこのチケットの受け入れ確認 11 で確かめるので、YGO-075 はこのチケットを待たない。
- PostgreSQL のサーバーの主版は **18** `[assumed]`（`.ai/environment.md` §5.1 の一覧の `initdb`・`pg_ctl`・`psql` の行と §3.1 の PostgreSQL の行。本番のマネージドサービスでも同じ主版を選ぶ、ADR-0010）。
  OQ-086 → 決定と `roadmap.md` §4 の M0 の依存の順（主版を決める → 秘書がマスターに伝える → 道具があることを確かめる → DB のテストを足す）に従う。道具はマスターが入れる（OQ-086 → 決定、`.ai/environment.md` §4.1 の 4・§5.1）。
  前提（始める前とマージの前）:
  - 秘書が `.ai/environment.md` §5.1 の一覧の `initdb`・`pg_ctl`・`psql` の主版 18 をマスターに伝えていること。
  - CI と秘書のジョブの環境で、`initdb`・`pg_ctl`・`psql` の `--version` が主版 18 を返すこと。ジョブの環境はジョブが確かめる（下の「確かめた事実」の道具の版）。CI での確かめは、秘書がマージの前に行う（このチケットを入れた木では `package.json` があるため `check.sh` が PostgreSQL 18 を必須にし、CI に道具がなければ以後の push で毎回失敗する）。
  前提のうえで、`check.sh` の 1 の段も、動く機械ごとに 3 つの道具の `--version` の主版を確かめ、違えば失敗する（前提が崩れたときに黙って通さないための確かめ）。
  主版を 18 から変えるときは、このチケットを始める前に、`.ai/environment.md` §3.1・§5.1 の主版を直し、秘書が改めて伝える。

## 範囲
- **使い捨ての PostgreSQL**（`.ai/environment.md` §4.1 の 4）を `scripts/check.sh` の Vitest の段の前に足す。
  - `mktemp -d` の一時ディレクトリに `initdb` し、`pg_ctl start` で起こす。`listen_addresses=''`（TCP で待ち受けない）で、Unix ソケットは一時ディレクトリの中。
  - 片付けの `trap` を EXIT・INT・TERM・HUP に掛ける。止められない・消せないときは失敗する（§4.4）。
  - `initdb`・`pg_ctl`・`psql` がなければ、理由を出して失敗する（飛ばさない）。
  - `initdb --version` の主版が `.ai/environment.md` §3.1 の PostgreSQL の行の主版（§5.1 の一覧と同じ 18）と合うかを確かめ、合わなければ要る主版を出して失敗する。
  - `package.json` があるときだけ動かす（Vitest の段と同じ条件）`[assumed]`。ただし `package.json` がなく `migrations/*.sql` があるときは、確かめる相手があるのに段を飛ばすことになるため、理由を出して失敗する（黙って飛ばさない）。
- **ひな型のデータベース**（§4.1 の 5）: `yuguregaoka_template` を作り、`migrations/*.sql` を名前の順に `psql -v ON_ERROR_STOP=1 --single-transaction -f` で当てる `[assumed]`。マイグレーションの道具は依存に足さない `[assumed]`。このチケットの時点では `migrations/` にファイルがなく、空のひな型になる（表は YGO-103・YGO-077 が足す）。
- **接続**（`.ai/environment.md` §4.2）: `check.sh` がテストに渡すのは、ソケットのディレクトリとひな型の DB の名前の環境変数だけ。テストの準備のコード `test/setup.ts` が、それを使ってテストのファイルごとに `CREATE DATABASE ... TEMPLATE yuguregaoka_template` で DB を作り、その DB を指す `DATABASE_URL` を組み立てる `[assumed]`。`.env*` のファイルは使わない（§4.2）。`vitest.config.ts` の `setupFiles` に `test/setup.ts` を足す。
- **外への接続を失敗させる**（`roadmap.md` A-07 の (4)・`tests/test-plan.md` の冒頭・`.ai/environment.md` §4.2）: `test/setup.ts` が、テストの中からのループバック（`localhost`・`127.0.0.1`・`::1`）と Unix ソケットのほかへの接続（例: `192.0.2.1`・`smtp.example.invalid`）を、接続を開く前に失敗させる `[assumed]`（Node.js の `net`・`tls` の接続の口を差し替える。依存は足さない）。A-07 の (4) の接続の検査のテストは、A-07 を確かめるチケットで足す（このチケットが足すテストは、下の TC-067 だけ）。
- **TC-067**（`tests/test-plan.md`、NFR-063）: `check.sh` の振る舞いはシェルのテストで確かめる（`tests/test-plan.md` の冒頭、TC-066 と同じ形）。`test/sh/test_TC_067_check_postgresql_stage.sh` が、`migrations/*.sql` があり `package.json` がない・`initdb` がない・`initdb` の主版が 18 でない・主版が 18 の 4 つの木で写した `check.sh` を動かし、`test-results/sh/test_TC_067_check_postgresql_stage.xml` に書く。どの木も 4 の段より前で止まるので PostgreSQL は起こさない。
- **DB のドライバ**: `pg` を `dependencies`、`@types/pg` を `devDependencies` に固定の版で足し、ADR-0106 の D1 のとおり同じ変更でロックファイルを直す `[assumed]`。
- **`scripts/` の ADR の参照**: `scripts/check.sh` と `scripts/prepare.sh` のコメントと出力の文の ADR の参照は、YGO-078 の変更（20261127-19e8fa）ですでに `ADR-0106` になっている。このチケットで足す段のコメントも `ADR-0106` を指し、`ADR-0103` を戻さない（受け入れ確認 11）。確かめの段の動きは変えない。
- **文書をそろえる**（同じ変更で今の状態に書き直す）:
  - `.ai/environment.md` §4.1: 冒頭の文を、`check.sh` が 1・2・4・5・6・7 を動かす形にし、4・5 をこのチケットで作ったものとして書く。3（型の検査と lint）は、M1 の TC が依存しないため M1 のチケットにせず §4.1 の 3 として残すと書く `[assumed]`。
  - `.ai/environment.md` §3.1: PostgreSQL の行に、`check.sh` が `initdb --version` の主版を確かめることを書く。
  - `.ai/tests/test-plan.md` に TC-067 の行、`.ai/INDEX.md` の TC の範囲を TC-067 まで。

## 直さないところと理由
- マイグレーションの表と TC-005 のテスト: YGO-103。残りの 6 表: YGO-077。
- 型の検査と lint（§4.1 の 3）: M1 の TC はどれも型の検査と lint の結果を確かめないため、M1 のチケットにしない `[assumed]`。
- `scripts/dev-db.sh`（開発の DB）: `check.sh` は使い捨ての PostgreSQL を使い、TC はこの台本を使わない。
- CI の workflow（`.github/`）・`.ai/status.md`: ジョブは書かない（CLAUDE.md）。
- 新しい OQ・要回答は 0 件（CI の道具の主版は `check.sh` が CI でも同じ段で確かめ、違えば失敗する。主版はマスターに聞かず秘書が伝える（OQ-086 → 決定）。ひな型の DB と接続の形は技術の細部で `[assumed]`）。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-076 check.sh の使い捨ての PostgreSQL と主版 18 の確かめ`・`状態: done`・`M: M1`。
2. `sh scripts/prepare.sh` のあと `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` の名前に `TC-033` を含む `testcase` が passed（`skipped`・`failure`・`error` の要素がない）のまま。
3. `scripts/check.sh` の使い捨ての PostgreSQL が `listen_addresses=''` で起き、`trap` が EXIT・INT・TERM・HUP に掛かっている。
4. `initdb`・`pg_ctl`・`psql` のどれかがないとき、`check.sh` は理由を出して終了コード 0 以外で終わる（飛ばさない）。`package.json` がなく `migrations/*.sql` があるときも、`check.sh` は理由を出して終了コード 0 以外で終わる。
5. `scripts/check.sh` に、`initdb --version` の主版を `.ai/environment.md` §3.1 の PostgreSQL の行の主版（§5.1 の一覧と同じ 18）と比べ、合わなければ終了コード 0 以外で終わる段がある。
6. `scripts/check.sh` がひな型の DB `yuguregaoka_template` を作り、`migrations/*.sql` を `psql -v ON_ERROR_STOP=1 --single-transaction -f` で名前の順に当てる。
7. `test/setup.ts` がファイルごとの DB を `TEMPLATE yuguregaoka_template` で作り、その DB を指す `DATABASE_URL` を組み立てる。`scripts/check.sh` が渡す環境変数はソケットのディレクトリとひな型の DB の名前だけ。
8. `scripts/check.sh` に、ネットワークを使うコマンド（`npm ci`・`npm install`・`curl`・`wget` など）がない。
9. `package.json` の `dependencies` に `pg`、`devDependencies` に `@types/pg` があり、版に `^`・`~` がない。`package-lock.json` に両方の名前がある。
10. `.ai/environment.md` §4.1 の 4・5 が作ったものとして書かれ、3 は M1 の TC が依存しないため M1 のチケットにしないと書かれていて、「この順に」の文言がない。§3.1 の PostgreSQL の行に `initdb --version` の主版の確かめが書かれている。
11. `scripts/` に `ADR-0103` が残っていない（`scripts/check.sh` と `scripts/prepare.sh` の参照が `ADR-0106`）。
12. `test/setup.ts` が、ループバックと Unix ソケットのほかへの接続を開く前に失敗させる。そのための依存を足していない（このチケットで足す依存は 9 の `pg`・`@types/pg` だけ）。

13. `test-results/sh/test_TC_067_check_postgresql_stage.xml` の TC-067 の testcase がすべて passed（`failure` がない）。

## 確かめた事実（変更 20261130-d79968 の時点）

| # | 根拠（ファイルと箇所） |
|---|---|
| 1 | このチケットの 1〜3 行目 |
| 2 | `pg`・`@types/pg`（`package.json`）・秘書が作った `package-lock.json`・`test/setup.ts`・`vitest.config.ts` の `setupFiles` がそろった今の木で、`sh scripts/prepare.sh` のあと `sh scripts/check.sh` を動かした結果: 終了コード 0 で `check: ok`。`test-results/junit.xml` の `TC-033 ルートの一覧に OAuth と WebAuthn の経路がない（FR-092）` の testcase に `skipped`・`failure`・`error` がない（`failures="0" errors="0" skipped="0"`）。`test_TC_066_check_requires_package_json: 3 件、失敗 0 件`・`test_TC_067_check_postgresql_stage: 4 件、失敗 0 件`。Vitest は `setupFiles` の `test/setup.ts`（`pg` を読み込み、ファイルごとの DB を作る）を通って動いた。終わったあと `/tmp/ygo-pg.*` は残っていなかった |
| 3 | `scripts/check.sh` の 4 の段: `postgresql.conf` に `listen_addresses=''` を足す行と、`trap 'pg_finish $?' EXIT`・`trap 'pg_finish 129' HUP`・`trap 'pg_finish 130' INT`・`trap 'pg_finish 143' TERM` の 4 行。片付けは `pg_cleanup`（止められない・消せないと失敗）。成功のときは Vitest の結果を確かめたあと `pg_cleanup` で片付けてから trap を外す |
| 4 | `scripts/check.sh` の 1 の段の `for tool in initdb pg_ctl psql` の「<道具> がない」と、0 の段の「package.json がないため migrations/*.sql を当てられない」。TC-067 の「initdb がないと check.sh が止まる」「migrations/*.sql があり package.json がないと check.sh が止まる」 |
| 5 | `scripts/check.sh` の 1 の段: 要る主版を `.ai/environment.md` の PostgreSQL の行の「サーバーの主版 N」から読み（読めなければ失敗）、3 つの道具の `--version` の主版と比べて、違えば「要る主版は 18」を出して失敗する。TC-067 の「initdb の主版が 18 でないと check.sh が止まる」「主版が 18 なら道具と主版の段で止まらない」 |
| 6 | `scripts/check.sh` の 5 の段: `CREATE DATABASE yuguregaoka_template` のあと、`migrations/*.sql` を名前の順に `psql -X -q -h <ソケット> -p 5432 -U postgres -v ON_ERROR_STOP=1 -d yuguregaoka_template --single-transaction -f` で当て、最後に `ALLOW_CONNECTIONS false` `[assumed]` |
| 7 | `test/setup.ts` の 2・3: `CREATE DATABASE ygo_test_<uuid> TEMPLATE <YGO_TEST_PG_TEMPLATE>` と `DATABASE_URL`（`postgresql://postgres@localhost:5432/<名前>?host=<ソケット>`）、その URL での `current_database()` の自己確かめ。`scripts/check.sh` の Vitest の行が渡すのは `YGO_TEST_PG_SOCKET_DIR`・`YGO_TEST_PG_TEMPLATE` の 2 つだけ（`export` しない）。`vitest.config.ts` の `setupFiles: ['test/setup.ts']` |
| 8 | `scripts/check.sh` に `npm ci`・`npm install`・`curl`・`wget` がない（npm を使うのは `npx --no-install vitest run` だけ） |
| 9 | `package.json` の `dependencies` に `"pg": "8.16.3"`、`devDependencies` に `"@types/pg": "8.15.5"`（`^`・`~` なし `[assumed]`）。`package-lock.json` の両方の名前は、秘書が作るロックファイル（下の「ロックファイル」）。`check.sh` の 1 の段が、両方がロックファイルにあることを確かめる |
| 10 | `.ai/environment.md` §4.1 の冒頭（「0・1・2・4・5・6・7 を動かす」。3 は M1 のチケットにしない。「この順に」はない）・4・5 と、§3.1 の PostgreSQL の行（3 つの道具の `--version` の主版の確かめ） |
| 11 | `scripts/` に `ADR-0103` が 0 件（足した段のコメントは `ADR-0068` を指す） |
| 12 | `test/setup.ts` の 1: `net.Socket.prototype.connect` と `tls.connect` を包み、Unix ソケットのパスと `localhost`・`127.0.0.1`・`::1` のほかは、元の関数を呼ばずに「テストの中から外への接続は許していない」を投げる。使う依存は `pg` と Node.js の標準のモジュールだけ |
| 13 | `test/sh/test_TC_067_check_postgresql_stage.sh` の 4 件。`check.sh` の `test/sh/test_TC_*.sh` の段が動かす |

- 道具の版: ジョブの環境の `initdb`・`pg_ctl`・`psql` は 18.7 を返し、`node` は主版 26。CI の主版はレポジトリからは確かめていない。依存の節の前提のとおり、CI での確かめは秘書がマージの前に行う。`check.sh` は CI でも同じ 1 の段で主版を確かめ、違えば失敗する（OQ-086 → 決定）。
- macOS のジョブの環境では、地域の設定が無効なまま `pg_ctl start` すると「postmaster became multithreaded during startup」で起きなかった。`initdb` と `pg_ctl start` を `LC_ALL=C` で動かす形にした `[assumed]`。起きなかったときも片付けが動き、`/tmp/ygo-pg.*` は残らなかった。
- ロックファイル（ADR-0106 の D1）: ジョブは npm を動かさず `package.json` だけを書き、`package-lock.json` は秘書がネットワークありで作ってこの変更に入れた（`node_modules/pg`・`node_modules/@types/pg` の項がある）。`check.sh` の 1 の段は、`package.json` の依存がロックファイルにないと失敗する。
- このジョブでは、Vitest の最中の `kill -INT` と、テストの中の `net.connect(25, '192.0.2.1')` の一時の確かめは動かせなかった（ジョブで動かせるコマンドが `sh scripts/check.sh` に限られた）。
