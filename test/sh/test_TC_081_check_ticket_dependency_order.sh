#!/bin/sh
# TC-081（NFR-063、YGO-127、R-084）: scripts/check.sh の依存の順の段は、.ai/roadmap.md §4 の
# 「### M1 の FR のチケット」の節の表の行だけを読み（ほかの節の YGO の行は読まない）、その行のチケットが「状態: done」か、その行の TC の欄の自分の TC（「（」より前の番号）のテストがあるのに、
# 前に要るチケットが「状態: done」でない・.ai/tickets/ にファイルがないときに、理由を出して 0 以外で終わる。
# 「（」より後ろの TC は数えない。前に要るチケットがすべて done なら、その段で止まらない。
# .ai/tickets/ にチケットがあるのに表の行がないと止まり、チケットも表の行もないときだけ、その段を飛ばす。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす。どの木も
# package.json を持たないので、PostgreSQL も Vitest も動かさない。ネットワークは使わない。
# チケットの番号（YGO-2NN）と TC の番号（TC-9NN）は、本物と見分けのつく偽の値。
# 結果は test-results/sh/test_TC_081_check_ticket_dependency_order.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_081_check_ticket_dependency_order
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg_stage='依存の順（YGO-127）'
msg_open='の前に要る YGO-200 が「状態: done」でない'
msg_nofile='の前に要る YGO-200 のチケットのファイルが .ai/tickets/ にない'
msg_norows='roadmap.md §4 の「M1 の FR のチケット」の節の表の行（| YGO-NNN | … |）がない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。
make_tree() {
    mkdir -p "$tmp/$1/scripts"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
}

# roadmap.md に表の行を置く: $1 は木の名前、$2 は TC の欄、$3 は前に要るチケットの欄。
roadmap_row() {
    mkdir -p "$tmp/$1/.ai"
    {
        echo '### M1 の FR のチケット'
        echo ''
        echo '| チケット | FR | TC | 前に要るチケット |'
        echo '|----------|----|----|------------------|'
        echo '| YGO-200 | —（例） | TC-900 | — |'
        echo "| YGO-201 | —（例） | $2 | $3 |"
    } > "$tmp/$1/.ai/roadmap.md"
}

# チケットを置く: $1 は木の名前、$2 はチケットの ID、$3 は状態（open か done）。
ticket() {
    mkdir -p "$tmp/$1/.ai/tickets"
    printf '# %s 例のチケット\n状態: %s\nM: M1\n' "$2" "$3" > "$tmp/$1/.ai/tickets/$2-example.md"
}

# 木で check.sh を動かし、終了コードを rc に、出力を $tmp/<木>.out に置く。
run_tree() {
    rc=0
    sh "$tmp/$1/scripts/check.sh" > "$tmp/$1.out" 2>&1 || rc=$?
}

record() {
    # $1: testcase の名前、$2: 失敗の文（空なら通った）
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

# 止まることを確かめる: $1 は木の名前、$2 は出るはずの文。失敗の文を f に置く。
expect_stop() {
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.out" || f="${f:+$f / }理由の文が出ない"
    [ -z "$f" ] || cat "$tmp/$1.out" >&2
}

# 依存の順の段では止まらないことを確かめる（その先の段で止まるのは構わない）: $1 は木の名前。
expect_pass() {
    f=""
    if grep -qF -- "$msg_stage" "$tmp/$1.out"; then
        f="依存の順の段で止まった"
        cat "$tmp/$1.out" >&2
    fi
}

# 1. done のチケットの前に要るチケットが open → 止まる。
make_tree done_open
roadmap_row done_open 'TC-901' 'YGO-200'
ticket done_open YGO-200 open
ticket done_open YGO-201 done
run_tree done_open
expect_stop done_open "YGO-201（状態: done）$msg_open"
record "TC-081 done のチケットの前に要るチケットが open だと check.sh が止まる" "$f"

# 2. open のチケットの自分の TC の *.test.ts があり、前に要るチケットが open → 止まる。
make_tree test_ts
roadmap_row test_ts 'TC-901' 'YGO-200'
ticket test_ts YGO-200 open
ticket test_ts YGO-201 open
mkdir -p "$tmp/test_ts/test"
printf '// example\n' > "$tmp/test_ts/test/test_TC_901_example.test.ts"
run_tree test_ts
expect_stop test_ts "YGO-201（TC-901 のテストがある）$msg_open"
record "TC-081 自分の TC の test.ts があり前に要るチケットが open だと check.sh が止まる" "$f"

# 3. open のチケットの自分の TC のシェルのテスト（test/sh）があり、前に要るチケットが open → 止まる。
make_tree test_sh
roadmap_row test_sh 'TC-901・TC-902' 'YGO-200'
ticket test_sh YGO-200 open
ticket test_sh YGO-201 open
mkdir -p "$tmp/test_sh/test/sh"
printf '#!/bin/sh\nexit 0\n' > "$tmp/test_sh/test/sh/test_TC_902_example.sh"
run_tree test_sh
expect_stop test_sh "YGO-201（TC-902 のテストがある）$msg_open"
record "TC-081 自分の TC の test/sh のテストがあり前に要るチケットが open だと check.sh が止まる" "$f"

# 4. 「（」より後ろの TC のテストだけがある → 数えないので止まらない。
make_tree paren
roadmap_row paren 'TC-902（TC-901 を使う振る舞いは YGO-202）' 'YGO-200'
ticket paren YGO-200 open
ticket paren YGO-201 open
mkdir -p "$tmp/paren/test"
printf '// example\n' > "$tmp/paren/test/test_TC_901_example.test.ts"
run_tree paren
expect_pass paren
record "TC-081 「（」より後ろの TC のテストは数えず check.sh が依存の順の段で止まらない" "$f"

# 5. 前に要るチケットがすべて done → 止まらない。
make_tree all_done
roadmap_row all_done 'TC-901' 'YGO-200'
ticket all_done YGO-200 done
ticket all_done YGO-201 done
mkdir -p "$tmp/all_done/test"
printf '// example\n' > "$tmp/all_done/test/test_TC_901_example.test.ts"
run_tree all_done
expect_pass all_done
record "TC-081 前に要るチケットがすべて done なら check.sh が依存の順の段で止まらない" "$f"

# 6. 前に要るチケットのファイルがない → 止まる。
make_tree no_file
roadmap_row no_file 'TC-901' 'YGO-200'
ticket no_file YGO-201 done
run_tree no_file
expect_stop no_file "YGO-201（状態: done）$msg_nofile"
record "TC-081 前に要るチケットのファイルがないと check.sh が止まる" "$f"

# 7. チケットがあるのに表の行がない → 止まる。
make_tree no_rows
mkdir -p "$tmp/no_rows/.ai"
printf '# 例の roadmap\n' > "$tmp/no_rows/.ai/roadmap.md"
ticket no_rows YGO-201 done
run_tree no_rows
expect_stop no_rows "$msg_norows"
record "TC-081 チケットがあるのに表の行がないと check.sh が止まる" "$f"

# 8. チケットも表の行もない → この段を飛ばす。
make_tree neither
run_tree neither
expect_pass neither
record "TC-081 チケットも表の行もないと check.sh が依存の順の段を飛ばす" "$f"

# 9. ほかの節（「M1 の土台のチケット」の形）の YGO の行は読まない: その行の TC のテストがあり前に要る
#    チケットが open でも止まらない。同じ木の「M1 の FR のチケット」の節の行は読む（前に要るものは done）。
make_tree other_section
roadmap_row other_section 'TC-901' 'YGO-200'
{
    echo ''
    echo '### M1 の土台のチケット'
    echo ''
    echo '| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |'
    echo '|----------|----------|---------------|------------------|'
    echo '| YGO-202 | 例の部品 | TC-903 | YGO-203 |'
} >> "$tmp/other_section/.ai/roadmap.md"
ticket other_section YGO-200 done
ticket other_section YGO-201 done
ticket other_section YGO-202 done
ticket other_section YGO-203 open
mkdir -p "$tmp/other_section/test"
printf '// example\n' > "$tmp/other_section/test/test_TC_903_example.test.ts"
run_tree other_section
expect_pass other_section
record "TC-081 M1 の FR のチケットの節の外の表の YGO の行は読まず check.sh が依存の順の段で止まらない" "$f"

# 10. 「M1 の FR のチケット」の節のあとに別の見出しが来たら、その先の行は読まない: 節の行が 1 つもなく、
#     チケットがある → 表の行がないとして止まる。
make_tree fr_heading_only
mkdir -p "$tmp/fr_heading_only/.ai"
{
    echo '### M1 の FR のチケット'
    echo ''
    echo '### ほかの節'
    echo ''
    echo '| YGO-201 | —（例） | TC-901 | YGO-200 |'
} > "$tmp/fr_heading_only/.ai/roadmap.md"
ticket fr_heading_only YGO-201 done
run_tree fr_heading_only
expect_stop fr_heading_only "$msg_norows"
record "TC-081 M1 の FR のチケットの節の次の見出しより後ろの行は読まず節の行がないと check.sh が止まる" "$f"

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
