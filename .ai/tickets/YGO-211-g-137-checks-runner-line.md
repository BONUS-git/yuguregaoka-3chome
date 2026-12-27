# YGO-211 G-137 check.sh に scripts/checks/ のファイルをすべて動かす行を足す
状態: done
M: M1
種類: 実装
担当: ジョブ

## 目的
G-137。`scripts/check.sh` に、`scripts/checks/` のファイルをすべて別のプロセスで動かす行を足す。YGO-187 は `check.sh` を変えずに台本を足したので、この行はまだない。YGO-189〜YGO-191・YGO-194〜YGO-205 の台本は、この行から `sh scripts/check.sh` のたびに動く。

## 依存
- 前に要るチケット: YGO-187 が `状態: done`
- 待つもの: なし

## 範囲
- `scripts/check.sh` に、`scripts/checks/` の `.sh`・`.py` をすべて、source せず別のプロセスで動かす行と、動かした数がファイルの数と合うことを確かめる行（動かす行が消えた・飛ばす形になった木で失敗にする。受け入れ確認 3）の 2 行を足す。1 つでも 0 以外なら、ファイル名を出して失敗にする。ファイルがあるのに動かさない形にしない（`scripts/checks/` があるのに飛ばす組み合わせは失敗にする）。`.sh`・`.py` でないファイルは失敗にし、`scripts/checks/` が空か、ないときは通す `[assumed]`。
- この `check.sh` の命令の変更は、マスターの承認を待つ（既にある `check.sh` の命令は変えない）。
- シェルのテスト `test/sh/test_TC_124_checks_runner_line.sh` を同じ変更で足し、TC-124（`.ai/tests/test-plan.md`）を確かめる（結果は `test-results/sh/`、testcase の名前の頭に `TC-124`）。写した `check.sh` を一時ディレクトリの木で動かし、0 を返す台本で通ること、台本が 0 以外を返すとファイル名を出して失敗すること、`scripts/checks/` にファイルがあるのに動かす行がない・飛ばす形のとき失敗することを確かめる。行の有無の確かめ（TC-112 (1)）は YGO-195 が受け持つ。
- YGO-189〜YGO-205 の本文は変えない。

## 受け入れ確認
1. `scripts/check.sh` が `scripts/checks/` のファイルをすべて別のプロセスで動かす行を持つ。
2. `scripts/checks/` の台本（YGO-187 の `project-name.sh` を含む）が、`sh scripts/check.sh` から動く。
3. TC-124 の `test/sh/test_TC_124_checks_runner_line.sh` が通り、台本が 0 以外を返す木と、`scripts/checks/` にファイルがあるのに動かす行を飛ばす木で `check.sh` が 0 以外になる。
4. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わる。
