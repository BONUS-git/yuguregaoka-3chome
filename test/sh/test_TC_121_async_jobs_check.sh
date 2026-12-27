#!/bin/sh
# TC-121（NFR-108、REQ-085、YGO-204、G-128）: scripts/checks/async-jobs.sh は、§2 の表の行のきっかけか入力が空・
# §4 の節に冪等か失敗のときの動きがない・§4 に節がない（ID が — の行はキュー名で突き合わせる）・節が §3 にだけある・
# §2 の表がない・async.md がない・囲みの中にだけ表と節がある木で、名前を出して 0 以外で終わる。
# そろった木（入力に \| を含む行を含む）と今のレポジトリでは通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。
# 結果は test-results/sh/test_TC_121_async_jobs_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_121_async_jobs_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP
cases=""
failures=0
total=0

record() {
    total=$((total + 1))
    if [ -z "$2" ]; then
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"/>
"
    else
        failures=$((failures + 1))
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"><failure message=\"$2\"/></testcase>
"
        echo "FAIL: $1: $2" >&2
    fi
}

# async.md の本文。$1 木、$2 は変える所（なし・pipe・kicker・input・idem・fail・nosec・replayfail・sec3・notable）。
write_doc() {
    m="${2:-}"
    {
        echo '# 非同期処理の設計'
        echo
        if [ "$m" != "notable" ]; then
            printf '%s\n' '## §2 ジョブの一覧' '' '| ID | キュー名 | きっかけ | 入力 | 出力 |' '|----|---------|---------|------|------|'
            if [ "$m" = "kicker" ]; then
                printf '%s\n' '| J1 | `a.one` |  | `run_id` | 出力 |'
            else
                printf '%s\n' '| J1 | `a.one` | 定時 | `run_id` | 出力 |'
            fi
            if [ "$m" = "input" ]; then
                printf '%s\n' '| J2 | `a.two` | キュー |   | 出力 |'
            elif [ "$m" = "pipe" ]; then
                printf '%s\n' '| J2 | `a.two` | 定時 \| 随時 |   | 出力 |'
            else
                printf '%s\n' '| J2 | `a.two` | キュー | `{kind: x \| y}` | 出力 |'
            fi
            printf '%s\n' '| — | `erasure.replay` | 手動 | なし | 出力 |' ''
            printf '%s\n' '| 処理 | 理由 |' '|---|---|' '| マッチング | 作らない |' ''
        fi
        printf '%s\n' '## §3 流れ' '' '### J0 の動き' '' '- 冪等 失敗' ''
        [ "$m" != "sec3" ] || printf '%s\n' '### J1 — 偽（`a.one`）' '' '- 冪等 失敗' ''
        printf '%s\n' '## §4 詳細' ''
        if [ "$m" != "nosec" ] && [ "$m" != "sec3" ]; then
            printf '%s\n' '### J1 — 偽（`a.one`）' ''
            if [ "$m" = "idem" ]; then
                printf '%s\n' '**失敗のとき**: 再試行'
            elif [ "$m" = "fail" ]; then
                printf '%s\n' '**冪等性**: キーで守る'
            else
                printf '%s\n' '**冪等性**: キーで守る' '' '**失敗のとき**: 再試行'
            fi
            printf '%s\n' ''
        fi
        printf '%s\n' '### J2 — 偽（`a.two`）' '' '冪等 失敗' ''
        if [ "$m" = "replayfail" ]; then
            printf '%s\n' '### `erasure.replay` — 偽' '' '冪等' ''
        else
            printf '%s\n' '### `erasure.replay` — 偽' '' '冪等 失敗' ''
        fi
        printf '%s\n' '## §5 設定' '' '### J9 — §4 の外' '' '冪等 失敗' ''
    } > "$tmp/$1/.ai/async.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/async-jobs.sh" "$d/scripts/checks/async-jobs.sh"
    write_doc "$1" "${2:-}"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/async-jobs.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    t="$1"; shift
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$t.err" || f="${f:+$f / }「$s」が出ない"
    done
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'async-jobs: ok' "$tmp/$1.out" || f="${f:+$f / }async-jobs: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1・12. そろった木（入力に \| を含む行がある）。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-121 そろった木で通り、何も書かない" "$f"

# きっかけのセルに \| があり入力が空の行。\| を区切りにすると列がずれて入力が空に見えず、通ってしまう。
make_tree pipe pipe
run_tree pipe
expect_fail pipe 'J2: §2 の入力が空'
record "TC-121 セルの中の \\| を区切りにせず、列がずれない" "$f"

# 2. きっかけが空。
make_tree kicker kicker
run_tree kicker
expect_fail kicker 'J1: §2 のきっかけが空'
record "TC-121 きっかけが空の行がある木で失敗する" "$f"

# 3. 入力が空。
make_tree input input
run_tree input
expect_fail input 'J2: §2 の入力が空'
record "TC-121 入力が空の行がある木で失敗する" "$f"

# 4. 冪等のない節。
make_tree idem idem
run_tree idem
expect_fail idem 'J1: §4 の節に冪等がない'
record "TC-121 冪等のない節がある木で失敗する" "$f"

# 5. 失敗の動きのない節。
make_tree fail fail
run_tree fail
expect_fail fail 'J1: §4 の節に失敗のときの動きがない'
record "TC-121 失敗の動きのない節がある木で失敗する" "$f"

# 6. §4 に節がない。
make_tree nosec nosec
run_tree nosec
expect_fail nosec 'J1: §4 に節がない'
record "TC-121 §4 に節がないジョブがある木で失敗する" "$f"

# 7. erasure.replay の節に「失敗」がない（— の行はキュー名で突き合わせる）。
make_tree replayfail replayfail
run_tree replayfail
expect_fail replayfail 'erasure.replay: §4 の節に失敗のときの動きがない'
record "TC-121 ID が — の行の節に失敗がない木で失敗する" "$f"

# 8. 節が §3 にだけある。
make_tree sec3 sec3
run_tree sec3
expect_fail sec3 'J1: §4 に節がない'
record "TC-121 節が §3 にだけある木で失敗する" "$f"

# 9. §2 の表がない。
make_tree notable notable
run_tree notable
expect_fail notable '§2 にジョブの表がない'
record "TC-121 §2 の表がない木で失敗する" "$f"

# 10. async.md がない（飛ばさない）。
make_tree no_file
rm "$tmp/no_file/.ai/async.md"
run_tree no_file
expect_fail no_file 'async.md'
record "TC-121 async.md がない木で失敗する（飛ばさない）" "$f"

# 11. 囲みの中にだけ表と節がある。
make_tree fenced
printf '%s\n' '# 非同期' '```' '## §2 ジョブの一覧' '| ID | キュー名 | きっかけ | 入力 | 出力 |' '| J1 | `a` | x | y | z |' '## §4 詳細' '### J1 — x' '冪等 失敗' '```' > "$tmp/fenced/.ai/async.md"
run_tree fenced
expect_fail fenced '§2 にジョブの表がない'
record "TC-121 表と節が囲みの中にだけある木で失敗する" "$f"

# 13. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/async-jobs.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'async-jobs: ok' "$tmp/repo.out" || f="${f:+$f / }async-jobs: ok が出ない"
record "TC-121 今のレポジトリで台本が通る" "$f"

mkdir -p "$out_dir"
{
    echo '<?xml version="1.0" encoding="UTF-8"?>'
    echo "<testsuites tests=\"$total\" failures=\"$failures\">"
    echo "  <testsuite name=\"$name\" tests=\"$total\" failures=\"$failures\">"
    printf '%s' "$cases"
    echo '  </testsuite>'
    echo '</testsuites>'
} > "$xml"

echo "$name: $total 件、失敗 $failures 件"
[ "$failures" -eq 0 ]
