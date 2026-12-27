#!/bin/sh
# TC-107（NFR-110、REQ-045、YGO-189、G-126）: scripts/checks/brief-map.sh は、表にない見出し・4 列目が空・存在しない番号・
# 範囲の中の番号の抜け・印のない行・1 行につながった 2 つの行・入力のファイルがない木で、0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_107_brief_map_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_107_brief_map_check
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

# 木を作る: 台本と、そろった 3 つのファイルを置く。囲みの中の # の行も入れる。
make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/brief-map.sh" "$d/scripts/checks/brief-map.sh"
    printf '%s\n' '# 題' '' '## 見出し A' '' '```' '# 囲みの中' '```' > "$d/.ai/brief.md"
    printf '%s\n' \
        '| ブリーフの見出し | F | 理由 | FR・NFR か 範囲の外 |' \
        '|---|---|---|---|' \
        '| 題 | 入れない | 例 | NFR-001 |' \
        '| 見出し A | F-01 | 例 | FR-001〜FR-003 |' \
        '' '表のあとの文。' > "$d/.ai/brief-map.md"
    printf '%s\n' \
        '| ID | 要求 | 区分 |' \
        '|---|---|---|' \
        '| FR-001 | 例 | [explicit] |' \
        '| FR-002 | 例 | [inferred] |' \
        '| FR-003 | 例 | [assumed] |' \
        '| NFR-001 | 例 | [explicit] |' > "$d/.ai/requirements.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/brief-map.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    # $1: 木、$2 以降: stderr に出るはずの文字列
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
    grep -qF 'brief-map: ok' "$tmp/$1.out" || f="${f:+$f / }brief-map: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。囲みの中の # は見出しに数えない。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-107 そろった木で通り、何も書かない" "$f"

# 2. 「範囲の外」だけの行。
make_tree out_of_scope
printf '\n## 見出し B\n' >> "$tmp/out_of_scope/.ai/brief.md"
printf '%s\n' \
    '| ブリーフの見出し | F | 理由 | FR・NFR か 範囲の外 |' \
    '|---|---|---|---|' \
    '| 題 | 入れない | 例 | NFR-001 |' \
    '| 見出し A | F-01 | 例 | FR-001〜FR-003 |' \
    '| 見出し B | 入れない | 例 | 範囲の外 |' > "$tmp/out_of_scope/.ai/brief-map.md"
run_tree out_of_scope
expect_ok out_of_scope
record "TC-107 「範囲の外」だけの行の木で通る" "$f"

# 3. 表にない見出し。
make_tree no_row
printf '\n## 見出し C\n' >> "$tmp/no_row/.ai/brief.md"
run_tree no_row
expect_fail no_row '表にない見出し' '見出し C'
record "TC-107 表にない見出しがある木で失敗し、見出しを出す" "$f"

# 4. 4 列目が空。
make_tree empty_col
printf '%s\n' \
    '| ブリーフの見出し | F | 理由 | FR・NFR か 範囲の外 |' \
    '|---|---|---|---|' \
    '| 題 | 入れない | 例 | NFR-001 |' \
    '| 見出し A | F-01 | 例 |  |' > "$tmp/empty_col/.ai/brief-map.md"
run_tree empty_col
expect_fail empty_col '4 列目が空'
record "TC-107 4 列目が空の木で失敗する" "$f"

# 5. 存在しない番号。
make_tree no_id
printf '%s\n' \
    '| ブリーフの見出し | F | 理由 | FR・NFR か 範囲の外 |' \
    '|---|---|---|---|' \
    '| 題 | 入れない | 例 | NFR-001 |' \
    '| 見出し A | F-01 | 例 | FR-001・FR-009 |' > "$tmp/no_id/.ai/brief-map.md"
run_tree no_id
expect_fail no_id 'FR-009'
record "TC-107 存在しない番号を書いた木で失敗し、番号を出す" "$f"

# 6. 範囲の中の番号が抜けた。
make_tree range_gap
printf '%s\n' \
    '| ID | 要求 | 区分 |' \
    '|---|---|---|' \
    '| FR-001 | 例 | [explicit] |' \
    '| FR-003 | 例 | [assumed] |' \
    '| NFR-001 | 例 | [explicit] |' > "$tmp/range_gap/.ai/requirements.md"
run_tree range_gap
expect_fail range_gap 'FR-002'
record "TC-107 範囲の中の番号が抜けた木で失敗し、番号を出す" "$f"

# 7. 印のない行。
make_tree no_mark
printf '%s\n' \
    '| ID | 要求 | 区分 |' \
    '|---|---|---|' \
    '| FR-001 | 例 | [explicit] |' \
    '| FR-002 | 例 | [inferred] |' \
    '| FR-003 | 例 | [assumed] |' \
    '| NFR-001 | 例 | 区分なし |' > "$tmp/no_mark/.ai/requirements.md"
run_tree no_mark
expect_fail no_mark '印のない行' 'NFR-001'
record "TC-107 印のない行がある木で失敗し、番号を出す" "$f"

# 8. 1 行につながった 2 つの行。
make_tree joined
printf '%s\n' \
    '| ID | 要求 | 区分 |' \
    '|---|---|---|' \
    '| FR-001 | 例 | [explicit] || FR-003 | 例 | なし |' \
    '| FR-002 | 例 | [inferred] |' \
    '| NFR-001 | 例 | [explicit] |' > "$tmp/joined/.ai/requirements.md"
run_tree joined
expect_fail joined '1 行に 2 つの行'
record "TC-107 2 つの行がつながった木で失敗する" "$f"

# 9. brief-map.md がない。
make_tree no_map
rm "$tmp/no_map/.ai/brief-map.md"
run_tree no_map
expect_fail no_map 'brief-map.md'
record "TC-107 brief-map.md がない木で失敗する（飛ばさない）" "$f"

# 10. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/brief-map.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'brief-map: ok' "$tmp/repo.out" || f="${f:+$f / }brief-map: ok が出ない"
record "TC-107 今のレポジトリで台本が通る" "$f"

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
