# CI が緑にならない原因の調べ（YGO-181）

確かめた事実（2026-12-25）: develop の最後のマージ（90ada374b466）の CI は、`prepare.sh` のあとの `check.sh` が「initdb がない: 検証の環境に PostgreSQL 18 のサーバーの道具を入れる」で止まり、赤だった。Node.js 26.15.0 は入り、`npm ci` も通った。版は原因ではない。直しは YGO-206 が受け持つ計画（`prepare.sh` が Linux の CI に限って道具を入れる）。

M1 の達成の点検で未達なのは「CI（GitHub Actions）が緑」の事実だけ。レポジトリの中に CI を赤にする原因がないかを、ネットワークなしで読んで確かめた。CI を実際に動かしてはいない。見込みはすべて `[assumed]`。

## 1. 読んだファイル

- `.github/workflows/check.yml`（秘書のもの。この調べのときだけ読んだ）
- `scripts/prepare.sh`・`scripts/check.sh`・`scripts/queue-install.mjs`
- `package.json`・`package-lock.json`
- `.gitignore`
- Node の版の指定: `package.json` の `engines.node`。`.nvmrc`・`.node-version`・`.tool-versions` は、ない
- `.ai/environment.md`（§3.1・§5・§5.1）・`.ai/gaps.md`（G-122）・`.ai/roadmap.md` §4

## 2. 項目

| 項目 | ファイル | 行 | CI で落ちうる理由 | 直すならどのチケットか |
|---|---|---|---|---|
| CI-01 PostgreSQL 18 の道具がない | `scripts/check.sh`・`.github/workflows/check.yml` | check.sh L384–401、check.yml L13・L18–27 | `ubuntu-latest` に `initdb`・`pg_ctl` はパスにない（Ubuntu のパッケージはパスに出さない）。`check.yml` の段に PostgreSQL を入れるものはなく、`check.sh` は道具がないと飛ばさずに失敗する。「initdb がない: …」で赤になる見込み | YGO-206（`prepare.sh` が Linux の CI に限って PostgreSQL 18 のサーバーの道具を入れる計画。TC-123。新しい ADR が ADR-0052 の D3 を置き換える）。2026-12-25 の CI の赤で確かめた |
| CI-02 起動の条件の言葉の食い違い | `.github/workflows/check.yml` | L6–8 | main と develop への push のときだけ動く。`environment.md` §5 の項目 (1)「push のたびに動く」と言葉が違う。赤の原因ではない | 秘書が G-122 を読み直すときの材料（チケットなし）。事実は `gaps.md` G-122・`environment.md` §5・`deploy/readiness.md` §4 に日付つきで記録した |
| CI-03 Node の版 | `package.json`・`check.yml` | package.json L6–8、check.yml L19–23 | 落ちない。`engines.node` の `26.x` を `node-version-file: package.json` が読む。版の指定がない、は当たらない | — |
| CI-04 ロックファイルと package.json | `package.json`・`package-lock.json` | package.json L14–34 | 落ちない。依存 17 個の名前と版がロックファイルと一致し、取り込み先は npm の公式の場所。Linux x64 用のネイティブのバイナリの行もある | — |
| CI-05 prepare.sh が CI の環境を前提にするか | `scripts/prepare.sh` | L14–26 | 落ちない。`npm ci` を動かすだけ。`package-lock.json` と `npm` があれば通る（`setup-node` が `npm` を入れる） | — |
| CI-06 test-results/ の扱い | `.gitignore`・`scripts/check.sh` | .gitignore L13 | 落ちない。`.gitignore` で除外し、`check.sh` は Vitest の前に消してから作り直す | — |
| CI-07 手元にだけあるファイル | `scripts/check.sh` | — | 落ちない。`check.sh` の段が頼るファイルは git で管理している。ファイルの有無で飛ばす段は、相手があれば失敗にする形（TC-067・TC-101） | — |
| CI-08 シェルの違い | `scripts/*.sh` | — | 落ちない見込み。Ubuntu の `sh` は dash。調べのとき `dash -n` で全スクリプトの構文が通った | — |
| CI-09 awk の違い | `scripts/check.sh` | — | 落ちない見込み。Ubuntu の awk は mawk。`check.sh` は POSIX の機能だけを使う | — |
| CI-10 ファイル名の大文字・小文字 | `src/`・`test/` | — | 落ちない。相対 import など 724 か所が git のファイル名と大文字・小文字まで一致した（Linux は区別する） | — |
| CI-11 時刻帯 | `src/`・`db/` | — | 落ちない。JST を +9 時間に固定して計算し、CI の機械の時刻帯（UTC）に頼らない。SQL に時刻帯に頼る関数はない | — |
| CI-12 ファイルの並び順 | `test/` | — | 落ちない。`readdirSync` が返す順に頼るテストはない | — |
| CI-13 PATH を組み替えるテスト | `test/sh/` | — | 落ちない見込み。TC-067・TC-101 は Linux でも同じに動く | — |

## 3. 結論

- CI を赤にする原因は CI-01 の 1 つだけ（CI の機械に PostgreSQL 18 の道具がない）。2026-12-25 の CI のログで確かめた。直しは YGO-206（TC-123）が受け持つ計画で、gaps の G-123 が受け持つ。
- GitHub の機械は毎回まっさらに作られる。YGO-206 の計画は、`prepare.sh` が Linux・`CI=true`・`initdb` なしのときだけ道具を入れる形で、`check.sh` は変えず、`initdb` を飛ばす形にしない。道具を入れることの承認は OQ-093 の決定（2026-12-29）で出ている。新しい ADR が ADR-0052 を置き換えるまでの ADR の決定は、ADR-0052 の D3（CI にはマスターが入れる）のまま。
- CI を動かして緑を確かめるのは秘書（`check.yml` の持ち主）。ジョブは CI を動かさない。
- 新しい OQ は立てない。ADR は、YGO-207 の変更が立てる（この調べの変更では立てない）。

## 4. 確かめ方

- `sh scripts/check.sh` が手元（ネットワークなし）で `check: ok` になること。
- Ubuntu の `sh` の再現（`sh` を dash にして `check.sh` を通す）は、この変更のジョブでは動かせるコマンドが限られたため動かしていない。CI-08 は調べのときの `dash -n` の結果による。秘書が CI を動かした結果で確かめる `[assumed]`。
- 実際の CI で赤になったら、その段の出力を読み、レポジトリの側の原因があれば M1 向きの直しのチケットを切る。
