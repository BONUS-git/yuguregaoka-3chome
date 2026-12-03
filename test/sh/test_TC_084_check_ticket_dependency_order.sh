#!/bin/sh
# TC-084（NFR-063、YGO-127、reviews/0009 の R-084、gaps.md G-087）: scripts/check.sh は、roadmap.md §4 の
# 「### M1 の FR のチケット」の表の行のチケットが着手済み（状態: done か、TC の欄の「（」より前の TC のテストがある）
# なのに、前に要るチケットにファイルがないか done でないものがあると止まる。チケットがあるのに表に行が 1 つもないときも止まる。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# ID はどれも偽の値（YGO-9xx・TC-9xx）。結果は test-results/sh/test_TC_084_check_ticket_dependency_order.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_084_check_ticket_dependency_order
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg='依存の順（YGO-127）'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。roadmap.md は write_roadmap で書く（書かなければない）。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai/tickets"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
}

# 表の 1 つを持つ roadmap.md を書く: $1 は木、標準入力は表の行。
write_roadmap() {
    {
        echo '# 開発ロードマップ'
        echo
        echo '### M1 の FR のチケット'
        echo
        echo '| チケット | FR | TC | 前に要るチケット |'
        echo '|----------|----|----|------------------|'
        cat
        echo
        echo '### 次の節'
    } > "$tmp/$1/.ai/roadmap.md"
}

# チケットを書く: $1 は木、$2 は YGO-NNN、$3 は状態（open か done）。
write_ticket() {
    printf '# %s 偽のチケット\n状態: %s\nM: M1\n' "$2" "$3" > "$tmp/$1/.ai/tickets/$2-example.md"
}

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

# 止まることを確かめる: $1 は木、$2 は出力に出るはずの文。
expect_stop() {
    run_tree "$1"
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF "$msg" "$tmp/$1.out" || f="${f:+$f / }依存の順の理由の文が出ない"
    [ -z "$2" ] || grep -qF -- "$2" "$tmp/$1.out" || f="${f:+$f / }「$2」が出ない"
}

# 止まらないことを確かめる（その先の段で止まるのは構わない）: $1 は木。
expect_pass() {
    run_tree "$1"
    f=""
    if grep -qF "$msg" "$tmp/$1.out"; then
        f="依存の順の段で止まった: $(grep -F "$msg" "$tmp/$1.out" | head -n 1)"
    fi
}

# 1. done のチケットの前に要るチケットが open → 止まる。
make_tree done_pre_open
write_ticket done_pre_open YGO-901 open
write_ticket done_pre_open YGO-902 done
printf '%s\n' '| YGO-901 | FR-901（偽） | TC-901 | — |' '| YGO-902 | FR-902（偽） | TC-902 | YGO-901 |' \
    | write_roadmap done_pre_open
expect_stop done_pre_open 'YGO-902 は着手済み（状態: done）なのに、前に要る YGO-901'
record "TC-084 done のチケットの前に要るチケットが open だと check.sh が止まる" "$f"

# 2. open のチケットの TC の .test.ts があり、前に要るチケットが open → 止まる。
make_tree test_ts_pre_open
write_ticket test_ts_pre_open YGO-901 open
write_ticket test_ts_pre_open YGO-902 open
mkdir -p "$tmp/test_ts_pre_open/test"
printf '// example\n' > "$tmp/test_ts_pre_open/test/test_TC_902_example.test.ts"
printf '%s\n' '| YGO-901 | FR-901（偽） | TC-901 | — |' '| YGO-902 | FR-902（偽） | TC-902 | YGO-901 |' \
    | write_roadmap test_ts_pre_open
expect_stop test_ts_pre_open 'YGO-902 は着手済み（TC-902 のテストがある）'
record "TC-084 TC の .test.ts があり前に要るチケットが open だと check.sh が止まる" "$f"

# 3. open のチケットの TC の test/sh のテストがあり、前に要るチケットが open → 止まる。
make_tree sh_pre_open
write_ticket sh_pre_open YGO-901 open
write_ticket sh_pre_open YGO-902 open
mkdir -p "$tmp/sh_pre_open/test/sh"
printf '#!/bin/sh\n' > "$tmp/sh_pre_open/test/sh/test_TC_902_example.sh"
printf '%s\n' '| YGO-901 | FR-901（偽） | TC-901 | — |' '| YGO-902 | FR-902（偽） | TC-902 | YGO-901 |' \
    | write_roadmap sh_pre_open
expect_stop sh_pre_open 'YGO-902 は着手済み（TC-902 のテストがある）'
record "TC-084 TC の test/sh のテストがあり前に要るチケットが open だと check.sh が止まる" "$f"

# 4. 「（」より後ろの TC のテストだけがある → 着手済みと数えず、止まらない。
make_tree tc_in_paren
write_ticket tc_in_paren YGO-901 open
write_ticket tc_in_paren YGO-902 open
mkdir -p "$tmp/tc_in_paren/test"
printf '// example\n' > "$tmp/tc_in_paren/test/test_TC_903_example.test.ts"
printf '%s\n' '| YGO-901 | FR-901（偽） | TC-901 | — |' \
    '| YGO-902 | —（偽の部品） | TC-902（部品を使う TC-903 は YGO-901） | YGO-901 |' \
    | write_roadmap tc_in_paren
expect_pass tc_in_paren
record "TC-084 TC の欄の「（」より後ろの TC のテストは着手済みと数えない" "$f"

# 5. 前に要るチケットがどれも done → 止まらない。
make_tree all_pre_done
write_ticket all_pre_done YGO-901 done
write_ticket all_pre_done YGO-903 done
write_ticket all_pre_done YGO-902 done
printf '%s\n' '| YGO-901 | FR-901（偽） | TC-901 | — |' '| YGO-903 | FR-903（偽） | TC-903 | — |' \
    '| YGO-902 | FR-902（偽） | TC-902 | YGO-901・YGO-903 |' | write_roadmap all_pre_done
expect_pass all_pre_done
record "TC-084 前に要るチケットがどれも done なら依存の順の段で止まらない" "$f"

# 6. 前に要るチケットのファイルがない → 止まる。
make_tree pre_missing
write_ticket pre_missing YGO-902 done
printf '%s\n' '| YGO-902 | FR-902（偽） | TC-902 | YGO-909 |' | write_roadmap pre_missing
expect_stop pre_missing '前に要る YGO-909'
record "TC-084 前に要るチケットのファイルがないと check.sh が止まる" "$f"

# 7. チケットはあるが表に行が 1 つもない → 止まる。
make_tree no_rows
write_ticket no_rows YGO-901 done
run_tree no_rows
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF '表に行が 1 つもない' "$tmp/no_rows.out" || f="${f:+$f / }表に行が 1 つもないことの理由の文が出ない"
record "TC-084 チケットがあるのに表に行が 1 つもないと check.sh が止まる" "$f"

# 8. チケットも表の行もない → 飛ばす（止まらない）。
make_tree none
expect_pass none
record "TC-084 チケットも表の行もないときは依存の順の段を飛ばす" "$f"

# 9. ほかの節の表は読まない → その表の行の依存が open でも止まらない。
make_tree other_section
write_ticket other_section YGO-901 open
write_ticket other_section YGO-902 done
write_ticket other_section YGO-903 done
{
    echo '# 開発ロードマップ'
    echo
    echo '### M1 の土台のチケット'
    echo
    echo '| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |'
    echo '|----------|----------|---------------|------------------|'
    echo '| YGO-902 | 偽の土台 | TC-902 | YGO-901 |'
    echo
    echo '### M1 の FR のチケット'
    echo
    echo '| チケット | FR | TC | 前に要るチケット |'
    echo '|----------|----|----|------------------|'
    echo '| YGO-903 | FR-903（偽） | TC-903 | — |'
} > "$tmp/other_section/.ai/roadmap.md"
expect_pass other_section
record "TC-084 M1 の FR のチケットの節のほかの表は読まない" "$f"

# 10. 次の見出しより後ろの表は読まない → その行の依存が open でも止まらない。
make_tree after_heading
write_ticket after_heading YGO-901 open
write_ticket after_heading YGO-902 done
write_ticket after_heading YGO-903 done
printf '%s\n' '| YGO-903 | FR-903（偽） | TC-903 | — |' '' '### 段階 2 の表' '' \
    '| YGO-902 | FR-902（偽） | TC-902 | YGO-901 |' | write_roadmap after_heading
expect_pass after_heading
record "TC-084 次の見出しより後ろの表の行は読まない" "$f"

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
