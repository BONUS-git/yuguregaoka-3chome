#!/bin/sh
# TC-120（NFR-107、REQ-084、YGO-203、G-128）: scripts/checks/api-policy.sh は、§1・§3・§4・§5・§7 の節がない・§7 に
# `### F-NN` がない・§5 にエラーの表がない・表に code の行がない・表が §5 の外にある・api.md がない・囲みの中にだけ
# 節と表がある木で、名前を出して 0 以外で終わる。そろった木と今のレポジトリでは通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。
# 結果は test-results/sh/test_TC_120_api_policy_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_120_api_policy_check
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

# api.md の本文。$1 木、$2 は省く節の接頭辞（省略は省かない）、$3 は §5 の表（full・header・none・moved）。
write_api() {
    t="${3:-full}"
    {
        echo '# API'
        echo
        [ "${2:-}" = "§1" ] || printf '%s\n' '## §1 原則' '' '- 方針' ''
        printf '%s\n' '## §2 責務' ''
        [ "${2:-}" = "§3" ] || printf '%s\n' '## §3 API の形' '' '- 形' ''
        [ "${2:-}" = "§4" ] || printf '%s\n' '## §4 認証と権限' '' '- 位置' ''
        if [ "${2:-}" != "§5" ]; then
            printf '%s\n' '## §5 エラーの形' '' '```json' '{"code": "x"}' '```' ''
            case "$t" in
            full) printf '%s\n' '| 状態コード | code |' '|---|---|' '| 400 | `validation_failed` |' '| 500 | `internal` |' '' ;;
            header) printf '%s\n' '| 状態コード | code |' '|---|---|' '' ;;
            esac
        fi
        printf '%s\n' '## §6 ページング' ''
        [ "$t" != "moved" ] || printf '%s\n' '| 状態コード | code |' '|---|---|' '| 400 | `validation_failed` |' ''
        if [ "${2:-}" != "§7" ]; then
            printf '%s\n' '## §7 機能ごと' ''
            [ "${2:-}" = "F" ] || printf '%s\n' '### F-01 偽の機能' '' '- GET /x' ''
        fi
        printf '%s\n' '## §8 作らない' ''
    } > "$tmp/$1/.ai/api.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/api-policy.sh" "$d/scripts/checks/api-policy.sh"
    write_api "$1" "${2:-}" "${3:-full}"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/api-policy.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'api-policy: ok' "$tmp/$1.out" || f="${f:+$f / }api-policy: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-120 そろった木で通り、何も書かない" "$f"

# 2〜5. 共通の決まりの節がない。
make_tree no_s1 "§1"
run_tree no_s1
expect_fail no_s1 '§1 原則'
record "TC-120 §1 原則の節がない木で失敗する" "$f"

make_tree no_s3 "§3"
run_tree no_s3
expect_fail no_s3 '§3'
record "TC-120 §3 API の形の節がない木で失敗する" "$f"

make_tree no_s4 "§4"
run_tree no_s4
expect_fail no_s4 '§4'
record "TC-120 §4 認証の節がない木で失敗する" "$f"

make_tree no_s5 "§5"
run_tree no_s5
expect_fail no_s5 '§5 エラーの形'
record "TC-120 §5 エラーの形の節がない木で失敗する" "$f"

# 6. §7 がない。
make_tree no_s7 "§7"
run_tree no_s7
expect_fail no_s7 '§7'
record "TC-120 §7 機能ごとの経路の節がない木で失敗する" "$f"

# 7. §7 に ### F-NN がない。
make_tree no_f "F"
run_tree no_f
expect_fail no_f '### F-NN'
record "TC-120 §7 に機能の経路の見出しがない木で失敗する" "$f"

# 8. §5 にエラーの表がない。
make_tree no_tbl "" none
run_tree no_tbl
expect_fail no_tbl '状態コードと code の表'
record "TC-120 §5 にエラーの表がない木で失敗する" "$f"

# 9. 表の見出しだけ。
make_tree no_row "" header
run_tree no_row
expect_fail no_row 'code の行'
record "TC-120 表に code の行がない木で失敗する" "$f"

# 10. 表が §5 の外にだけある。
make_tree moved "" moved
run_tree moved
expect_fail moved '状態コードと code の表'
record "TC-120 表が §5 の外にだけある木で失敗する" "$f"

# 11. api.md がない（飛ばさない）。
make_tree no_file
rm "$tmp/no_file/.ai/api.md"
run_tree no_file
expect_fail no_file 'api.md'
record "TC-120 api.md がない木で失敗する（飛ばさない）" "$f"

# 12. 囲みの中にだけ節と表がある。
make_tree fenced
printf '%s\n' '# API' '```' '## §1 原則' '## §3 API の形' '## §4 認証' '## §5 エラーの形' '| 状態コード | code |' '| 400 | `a` |' '## §7 機能' '### F-01 x' '```' > "$tmp/fenced/.ai/api.md"
run_tree fenced
expect_fail fenced '§1 原則' '§5 エラーの形' '§7'
record "TC-120 囲みの中にだけ節と表がある木で失敗する" "$f"

# 13. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/api-policy.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'api-policy: ok' "$tmp/repo.out" || f="${f:+$f / }api-policy: ok が出ない"
record "TC-120 今のレポジトリで台本が通る" "$f"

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
