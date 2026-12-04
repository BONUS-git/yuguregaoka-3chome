#!/bin/sh
# TC-088（NFR-063、YGO-126、reviews/0009 の R-083）: scripts/check.sh は、.ai/roadmap.md §4 の M1 の表の行の TC
# （TC の列の最初の「（」より前）のテストがどれもあるのに、その行のチケットが「状態: open」のときに、その ID を出して止まる。
# テストがあるのに表がない（roadmap.md がない・表の見出しがない）・チケットのファイルがない・2 つある・2 行目が状態の行でないときも止まる（飛ばさない）。
# テストが一部欠けている・チケットが done・テストがあるのが括弧の中の TC だけのときは、この段で止まらない。
# 一時ディレクトリに偽の ID（YGO-9xx・TC-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_088_check_open_ticket_with_tests.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_088_check_open_ticket_with_tests
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。表・チケット（YGO-901 は done、YGO-902・YGO-903 は open）を置く。
# 前に要るチケットは done の YGO-901 だけにして、TC-087 の段（前に要るチケットが open なら止まる）に掛からないようにする。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai/tickets" "$tmp/$1/test"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    cat > "$tmp/$1/.ai/roadmap.md" <<'EOF'
# 例の道筋

## §4 MVP（段階 1）

### M1 の土台のチケット

| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |
|----------|----------|---------------|------------------|
| YGO-901 | 例の土台 | TC-901 | — |

### M1 の FR のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|
| YGO-902 | FR-901（例） | TC-902・TC-903（例を使う TC-904 は YGO-903） | YGO-901 |
| YGO-903 | FR-902（例） | TC-904・TC-905 | YGO-901 |

### 受け入れ条件
EOF
    # 依存の節は表の列と同じにして、TC-091 の段（YGO-148）に掛からないようにする。
    printf '# YGO-901 例の土台\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' > "$tmp/$1/.ai/tickets/YGO-901-example-base.md"
    printf '# YGO-902 例の FR\n状態: open\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/$1/.ai/tickets/YGO-902-example-fr.md"
    printf '# YGO-903 例の FR の続き\n状態: open\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/$1/.ai/tickets/YGO-903-example-next.md"
}

# 木に TC のテストを置く: $1 は木の名前、残りは TC の番号（例: 902）。題は番号ごとに変える。
put_tests() {
    tree=$1
    shift
    for n in "$@"; do
        printf '// example\n' > "$tmp/$tree/test/test_TC_${n}_example_subject_${n}.test.ts"
    done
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

# 止まることを確かめる: $1 は木の名前、$2 は出るはずの文。この段の先（package.json の段）に進んでいないこと。
expect_stop() {
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.out" || f="${f:+$f / }「$2」が出ない"
    if grep -qF -- "$next" "$tmp/$1.out"; then
        f="${f:+$f / }この段で止まらずに次の段に進んだ"
    fi
}

# 止まらないことを確かめる: $1 は木の名前。この段の文が出ず、次の段（package.json の段）まで進む。
expect_pass() {
    f=""
    if grep -qF -- 'YGO-126' "$tmp/$1.out"; then
        f="この段の文が出た"
    fi
    grep -qF -- "$next" "$tmp/$1.out" || f="${f:+$f / }次の段まで進まない"
}

# a. TC-902・TC-903 のテストがどちらもあり、YGO-902 が open → 0 以外で、YGO-902 を出す。
make_tree open_all
put_tests open_all 902 903
run_tree open_all
expect_stop open_all 'YGO-902 の TC（TC-902 TC-903）のテストがそろっているのに'
record "TC-088 TC のテストがそろったチケットが open なら check.sh が止まり ID を出す" "$f"

# b. TC-902 のテストだけがある（TC-903 が欠けている）→ この段では止まらない。
make_tree open_partial
put_tests open_partial 902
run_tree open_partial
expect_pass open_partial
record "TC-088 TC のテストが一部欠けているチケットは open でもこの段で止まらない" "$f"

# c. TC-902・TC-903 のテストがどちらもあり、YGO-902 が done → この段では止まらない。
make_tree done_all
put_tests done_all 902 903
printf '# YGO-902 例の FR\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/done_all/.ai/tickets/YGO-902-example-fr.md"
run_tree done_all
expect_pass done_all
record "TC-088 TC のテストがそろったチケットが done ならこの段で止まらない" "$f"

# d. テストがあるのは YGO-902 の行の括弧の中の TC-904 だけ（YGO-903 の TC-905 は欠けている）→ この段では止まらない。
make_tree paren_only
put_tests paren_only 904
run_tree paren_only
expect_pass paren_only
record "TC-088 括弧の中の TC だけにテストがある行はこの段で止まらない" "$f"

# e. TC-902・TC-903 のテストがどちらもあり、YGO-902 のチケットのファイルがない → 0 以外。
make_tree no_ticket
put_tests no_ticket 902 903
rm "$tmp/no_ticket/.ai/tickets/YGO-902-example-fr.md"
run_tree no_ticket
expect_stop no_ticket '.ai/tickets/YGO-902-*.md が 1 つでない'
record "TC-088 TC のテストがそろった行のチケットのファイルがないと check.sh が止まる" "$f"

# f. TC のテストがあるのに .ai/roadmap.md がない → 0 以外。
make_tree no_table
put_tests no_table 902
rm "$tmp/no_table/.ai/roadmap.md"
run_tree no_table
expect_stop no_table 'test/ に TC のテストがあるのに、.ai/roadmap.md §4 に'
record "TC-088 TC のテストがあるのに表がないと check.sh が止まる" "$f"

# g. TC-902・TC-903 のテストがどちらもあり、YGO-902 の 2 行目が状態の行でない → 0 以外。
make_tree no_status
put_tests no_status 902 903
printf '# YGO-902 例の FR\nM: M1\n状態: open\n' > "$tmp/no_status/.ai/tickets/YGO-902-example-fr.md"
run_tree no_status
expect_stop no_status 'YGO-902-example-fr.md の 2 行目が状態の行'
record "TC-088 TC のテストがそろった行のチケットの 2 行目が状態の行でないと check.sh が止まる" "$f"

# h. TC-902・TC-903 のテストがどちらもあり、YGO-902 のチケットのファイルが 2 つある → 0 以外で、2 個と出す。
make_tree two_tickets
put_tests two_tickets 902 903
printf '# YGO-902 例の FR の写し\n状態: done\nM: M1\n' > "$tmp/two_tickets/.ai/tickets/YGO-902-example-copy.md"
run_tree two_tickets
expect_stop two_tickets '.ai/tickets/YGO-902-*.md が 1 つでない（2 個）'
record "TC-088 TC のテストがそろった行のチケットのファイルが 2 つあると check.sh が止まる" "$f"

# i. TC のテストがあり、roadmap.md はあるが「### M1 の土台のチケット」の見出しがない → 0 以外。
make_tree no_base_heading
put_tests no_base_heading 902
grep -vxF '### M1 の土台のチケット' "$tmp/no_base_heading/.ai/roadmap.md" > "$tmp/no_base_heading.roadmap" || true
mv "$tmp/no_base_heading.roadmap" "$tmp/no_base_heading/.ai/roadmap.md"
run_tree no_base_heading
expect_stop no_base_heading 'test/ に TC のテストがあるのに、.ai/roadmap.md §4 に'
record "TC-088 roadmap.md に M1 の土台のチケットの表の見出しがないと check.sh が止まる" "$f"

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
