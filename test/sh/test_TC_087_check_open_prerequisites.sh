#!/bin/sh
# TC-087（NFR-063、YGO-143、G-099、R-084）: scripts/check.sh は、.ai/roadmap.md §4 の M1 の表の行の TC
# （TC の列の最初の「（」より前）のどれかのテストがあるのに、その行の前に要るチケットが「状態: open」のときに、
# その行のチケットと前に要るチケットの ID を出して止まる。前に要るチケットのファイルがない・2 つある・
# 2 行目が状態の行でないときも止まる（飛ばさない）。
# 前に要るチケットが done・その行の TC のテストがない・テストがあるのが括弧の中の TC だけのときは、この段で止まらない。
# 一時ディレクトリに偽の ID（YGO-9xx・TC-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_087_check_open_prerequisites.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_087_check_open_prerequisites
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前、$2 は YGO-901（YGO-902 の前に要るチケット）の状態（open・done）。
# どの木でも、行の TC のテストは一部だけに置くので、TC-088 の段（テストがそろった行のチケットが open）には掛からない。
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
| YGO-903 | FR-902（例） | TC-904・TC-905 | — |

### 受け入れ条件
EOF
    # 依存の節は表の列と同じにして、TC-091 の段（YGO-148）に掛からないようにする。
    printf '# YGO-901 例の土台\n状態: %s\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' "$2" > "$tmp/$1/.ai/tickets/YGO-901-example-base.md"
    printf '# YGO-902 例の FR\n状態: open\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/$1/.ai/tickets/YGO-902-example-fr.md"
    printf '# YGO-903 例の FR の続き\n状態: open\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' > "$tmp/$1/.ai/tickets/YGO-903-example-next.md"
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

# 止まることを確かめる: $1 は木の名前、残りは出るはずの文。この段の先（package.json の段）に進んでいないこと。
expect_stop() {
    f=""
    tree=$1
    shift
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$tree.out" || f="${f:+$f / }「${s}」が出ない"
    done
    if grep -qF -- "$next" "$tmp/$tree.out"; then
        f="${f:+$f / }この段で止まらずに次の段に進んだ"
    fi
}

# 止まらないことを確かめる: $1 は木の名前。この段の文が出ず、次の段（package.json の段）まで進む。
expect_pass() {
    f=""
    if grep -qF -- 'YGO-143' "$tmp/$1.out"; then
        f="この段の文が出た"
    fi
    grep -qF -- "$next" "$tmp/$1.out" || f="${f:+$f / }次の段まで進まない"
}

# a. TC-902 のテストがあり（TC-903 は欠けている）、前に要る YGO-901 が open → 0 以外で、YGO-902 と YGO-901 を出す。
make_tree pre_open open
put_tests pre_open 902
run_tree pre_open
expect_stop pre_open 'YGO-902 の TC（TC-902 TC-903）のテストがあるのに、前に要る YGO-901 が「状態: open」'
record "TC-087 テストのある TC を受け持つ行の前に要るチケットが open なら check.sh が止まり ID を出す" "$f"

# b. TC-902 のテストがあり、前に要る YGO-901 のチケットのファイルがない → 0 以外。
make_tree pre_missing done
put_tests pre_missing 902
rm "$tmp/pre_missing/.ai/tickets/YGO-901-example-base.md"
run_tree pre_missing
expect_stop pre_missing '前に要る YGO-901 の .ai/tickets/YGO-901-*.md が 1 つでない（0 個）'
record "TC-087 テストのある TC を受け持つ行の前に要るチケットのファイルがないと check.sh が止まる" "$f"

# c. TC-902 のテストがあり、前に要る YGO-901 が done → この段では止まらない。
make_tree pre_done done
put_tests pre_done 902
run_tree pre_done
expect_pass pre_done
record "TC-087 前に要るチケットがどれも done ならこの段で止まらない" "$f"

# d. テストがあるのは YGO-903 の TC-905 だけ（YGO-902 の行の TC のテストはない）、YGO-901 が open → この段では止まらない。
make_tree no_row_test open
put_tests no_row_test 905
run_tree no_row_test
expect_pass no_row_test
record "TC-087 TC のテストがない行は前に要るチケットが open でもこの段で止まらない" "$f"

# e. テストがあるのは YGO-902 の行の括弧の中の TC-904 だけ、YGO-901 が open → この段では止まらない。
make_tree paren_only open
put_tests paren_only 904
run_tree paren_only
expect_pass paren_only
record "TC-087 括弧の中の TC だけにテストがある行は前に要るチケットが open でもこの段で止まらない" "$f"

# f. TC-902 のテストがあり、前に要る YGO-901 の 2 行目が状態の行でない → 0 以外。
make_tree pre_no_status done
put_tests pre_no_status 902
printf '# YGO-901 例の土台\nM: M1\n状態: done\n' > "$tmp/pre_no_status/.ai/tickets/YGO-901-example-base.md"
run_tree pre_no_status
expect_stop pre_no_status 'YGO-901-example-base.md の 2 行目が状態の行'
record "TC-087 前に要るチケットの 2 行目が状態の行でないと check.sh が止まる" "$f"

# g. TC-902 のテストがあり、前に要る YGO-901 のチケットのファイルが 2 つある → 0 以外で、2 個と出す。
make_tree pre_two done
put_tests pre_two 902
printf '# YGO-901 例の土台の写し\n状態: done\nM: M1\n' > "$tmp/pre_two/.ai/tickets/YGO-901-example-copy.md"
run_tree pre_two
expect_stop pre_two '前に要る YGO-901 の .ai/tickets/YGO-901-*.md が 1 つでない（2 個）'
record "TC-087 前に要るチケットのファイルが 2 つあると check.sh が止まる" "$f"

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
