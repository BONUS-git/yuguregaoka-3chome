#!/bin/sh
# TC-098（NFR-063、YGO-156、G-101）: scripts/check.sh は、.ai/tickets/ のチケットのうち 2 行目が「状態: open」で
# 3 行目が「M: M1」のものの ID が、.ai/roadmap.md §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表の
# どちらの行の最初の列にもないとき、その ID を出して止まる。M1 の open のチケットがあるのに表の見出しがない・
# 表に行がないときも止まる（飛ばさない）。2 行目が done のチケット・3 行目が M1 でないチケットは読まない。
# 一時ディレクトリに偽の ID（YGO-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 木の test/ には名前に TC-NNN のないテストだけを置き、A・C の段（test_TC_* のあるときだけ動く）に掛からないようにする。
# 結果は test-results/sh/test_TC_098_check_m1_open_ticket_has_row.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_098_check_m1_open_ticket_has_row
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。表（YGO-901・YGO-902 の行）とチケット（YGO-901 は done、YGO-902 は open）を置く。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai/tickets" "$tmp/$1/test"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    printf '// example\n' > "$tmp/$1/test/example.test.ts"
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
| YGO-902 | FR-901（例） | TC-902 | YGO-901 |

### M2 のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|
| YGO-905 | FR-905（例） | TC-905 | — |

### 受け入れ条件
EOF
    # 依存の節は表の列と同じにして、TC-091 の段（YGO-148）に掛からないようにする。
    printf '# YGO-901 例の土台\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' > "$tmp/$1/.ai/tickets/YGO-901-example-base.md"
    printf '# YGO-902 例の FR\n状態: open\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/$1/.ai/tickets/YGO-902-example-fr.md"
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
    if grep -qF -- 'YGO-156' "$tmp/$1.out"; then
        f="この段の文が出た"
    fi
    grep -qF -- "$next" "$tmp/$1.out" || f="${f:+$f / }次の段まで進まない"
}

# a. 2 行目が open・3 行目が M1 の YGO-904 に表の行がない → 0 以外で、YGO-904 を出す。
make_tree open_no_row
printf '# YGO-904 例の行のないチケット\n状態: open\nM: M1\n' > "$tmp/open_no_row/.ai/tickets/YGO-904-example-no-row.md"
run_tree open_no_row
expect_stop open_no_row 'M1 の open のチケット（YGO-904）に .ai/roadmap.md §4 の M1 の表の行がない'
record "TC-098 M1 の open のチケットに表の行がなければ check.sh が止まり ID を出す" "$f"

# b. 同じ YGO-904 の 2 行目が done → この段では止まらない。
make_tree done_no_row
printf '# YGO-904 例の行のないチケット\n状態: done\nM: M1\n' > "$tmp/done_no_row/.ai/tickets/YGO-904-example-no-row.md"
run_tree done_no_row
expect_pass done_no_row
record "TC-098 表の行のない M1 のチケットが done ならこの段で止まらない" "$f"

# c. 3 行目が M1 でない open の YGO-904 → 行がなくてもこの段では止まらない。
make_tree other_m_no_row
printf '# YGO-904 例の行のないチケット\n状態: open\nM: M2\n' > "$tmp/other_m_no_row/.ai/tickets/YGO-904-example-no-row.md"
run_tree other_m_no_row
expect_pass other_m_no_row
record "TC-098 M1 でない open のチケットは表の行がなくてもこの段で止まらない" "$f"

# d. M1 の open のチケット（YGO-902）があるのに「### M1 の FR のチケット」の見出しがない → 0 以外。
make_tree no_fr_heading
grep -vxF '### M1 の FR のチケット' "$tmp/no_fr_heading/.ai/roadmap.md" > "$tmp/no_fr_heading.roadmap" || true
mv "$tmp/no_fr_heading.roadmap" "$tmp/no_fr_heading/.ai/roadmap.md"
run_tree no_fr_heading
expect_stop no_fr_heading 'M1 の open のチケット（YGO-902）があるのに、.ai/roadmap.md §4 に'
record "TC-098 M1 の open のチケットがあるのに表の見出しがないと check.sh が止まる" "$f"

# e. M1 の open のチケットがあるのに roadmap.md がない → 0 以外。
make_tree no_roadmap
rm "$tmp/no_roadmap/.ai/roadmap.md"
run_tree no_roadmap
expect_stop no_roadmap 'M1 の open のチケット（YGO-902）があるのに、.ai/roadmap.md §4 に'
record "TC-098 M1 の open のチケットがあるのに roadmap.md がないと check.sh が止まる" "$f"

# f. 見出しはあるが M1 の表に行が 1 つもない → 0 以外。
make_tree no_rows
grep -vE '^\| YGO-90[12] \|' "$tmp/no_rows/.ai/roadmap.md" > "$tmp/no_rows.roadmap" || true
mv "$tmp/no_rows.roadmap" "$tmp/no_rows/.ai/roadmap.md"
run_tree no_rows
expect_stop no_rows '.ai/roadmap.md §4 の M1 の表にチケットの行がない'
record "TC-098 M1 の open のチケットがあるのに M1 の表に行がないと check.sh が止まる" "$f"

# g. M1 の open の YGO-905 の行が M1 の表の外（M2 の表）にだけある → 0 以外で、YGO-905 を出す。
make_tree row_outside_m1
printf '# YGO-905 例の M2 の表にだけ行のあるチケット\n状態: open\nM: M1\n' > "$tmp/row_outside_m1/.ai/tickets/YGO-905-example-m2-row.md"
run_tree row_outside_m1
expect_stop row_outside_m1 'M1 の open のチケット（YGO-905）に .ai/roadmap.md §4 の M1 の表の行がない'
record "TC-098 M1 の open のチケットの行が M1 の表の外にだけあると check.sh が止まる" "$f"

# h. M1 の open のチケットがどれも表に行を持つ → この段では止まらない。
make_tree all_rows
run_tree all_rows
expect_pass all_rows
record "TC-098 M1 の open のチケットにどれも表の行があればこの段で止まらない" "$f"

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
