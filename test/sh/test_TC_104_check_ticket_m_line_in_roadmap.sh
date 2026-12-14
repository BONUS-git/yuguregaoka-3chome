#!/bin/sh
# TC-104（NFR-063、YGO-179、R-110）: scripts/check.sh の M の行の段は、.ai/tickets/ のチケットのうち 3 行目が「M:」で
# 始まるもの（状態に依らない）の 3 行目が「M: M<n>」の形でない・その M<n> が .ai/roadmap.md の「- M<n>: 」の行にない
# とき、その ID を出して止まる。読むチケットがあるのに roadmap.md がない・「- M<n>: 」の行がないときも止まる（飛ばさない）。
# 一時ディレクトリに偽の ID（YGO-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 木には test/・src/・package.json を置かず、テストとコードの段に掛からないようにする。
# 結果は test-results/sh/test_TC_104_check_ticket_m_line_in_roadmap.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_104_check_ticket_m_line_in_roadmap
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段を過ぎると、木に requirements.md がないので次の段（今の M の FR の段）の文で止まる。
next='requirements.md に FR-901 の行がない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。M1 の表（YGO-901 の行）と、今の M の範囲の行（M0〜M2）と、
# done の M1 のチケット YGO-901 を置く。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai/tickets"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    printf '例の構想\n' > "$tmp/$1/.ai/brief.md"
    printf '例の使用許諾\n' > "$tmp/$1/LICENSE"
    cat > "$tmp/$1/.ai/roadmap.md" <<'EOF'
# 例の道筋

### 今の M の範囲

- M0: 例の基盤（FR なし）
- M1: 例の住所。FR-901
- M2: 例の手紙。FR-902

## §4 MVP（段階 1）

### M1 の土台のチケット

| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |
|----------|----------|---------------|------------------|
| YGO-901 | 例の土台 | TC-901 | — |

### M1 の FR のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|

### 受け入れ条件
EOF
    # 依存の節は表の列と同じにして、TC-091 の段（YGO-148）に掛からないようにする。
    printf '# YGO-901 例の土台\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: —\n' > "$tmp/$1/.ai/tickets/YGO-901-example-base.md"
    # 3 行目が「M:」で始まらない古いチケットは読まれない。
    printf '# YGO-902 例の古いチケット\n状態: done\n\n## 依存\n- 前に要るチケット: —\n' > "$tmp/$1/.ai/tickets/YGO-902-example-old.md"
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

# 止まることを確かめる: $1 は木の名前、$2 は出るはずの文。この段の先（今の M の FR の段）に進んでいないこと。
expect_stop() {
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.out" || f="${f:+$f / }「$2」が出ない"
    if grep -qF -- "$next" "$tmp/$1.out"; then
        f="${f:+$f / }この段で止まらずに次の段に進んだ"
    fi
}

# 止まらないことを確かめる: $1 は木の名前。この段の文が出ず、次の段（今の M の FR の段）まで進む。
expect_pass() {
    f=""
    if grep -qF -- 'M の行の段' "$tmp/$1.out"; then
        f="この段の文が出た"
    fi
    grep -qF -- "$next" "$tmp/$1.out" || f="${f:+$f / }次の段まで進まない"
}

# a. どのチケットの 3 行目も roadmap にある M（M1・M2）→ この段では止まらない。
make_tree all_known
printf '# YGO-903 例の M2 のチケット\n状態: open\nM: M2\n\n## 依存\n- 前に要るチケット: —\n' > "$tmp/all_known/.ai/tickets/YGO-903-example-m2.md"
run_tree all_known
expect_pass all_known
record "TC-104 3 行目がどれも roadmap にある M ならこの段で止まらない" "$f"

# b. done のチケットの 3 行目が roadmap にない M7 → 0 以外で、ID を出す。
make_tree done_m7
printf '# YGO-904 例の M7 のチケット\n状態: done\nM: M7\n' > "$tmp/done_m7/.ai/tickets/YGO-904-example-m7.md"
run_tree done_m7
expect_stop done_m7 'M の行の段: チケット（YGO-904）の 3 行目が'
record "TC-104 done のチケットの 3 行目が roadmap にない M7 なら check.sh が止まり ID を出す" "$f"

# c. open のチケットの 3 行目が roadmap にない M7 → 0 以外で、ID を出す。
make_tree open_m7
printf '# YGO-905 例の M7 のチケット\n状態: open\nM: M7\n' > "$tmp/open_m7/.ai/tickets/YGO-905-example-m7.md"
run_tree open_m7
expect_stop open_m7 'M の行の段: チケット（YGO-905）の 3 行目が'
record "TC-104 open のチケットの 3 行目が roadmap にない M7 なら check.sh が止まり ID を出す" "$f"

# d. 3 行目が「M: M<n>」の形でない（「M: MVP の後」）→ 0 以外で、ID を出す。
make_tree not_m_form
printf '# YGO-906 例の MVP の後のチケット\n状態: open\nM: MVP の後\n' > "$tmp/not_m_form/.ai/tickets/YGO-906-example-after-mvp.md"
run_tree not_m_form
expect_stop not_m_form 'M の行の段: チケット（YGO-906）の 3 行目が'
record "TC-104 3 行目が M: M<n> の形でなければ check.sh が止まり ID を出す" "$f"

# e. 読むチケットがあるのに roadmap.md に「- M<n>: 」の行がない → 0 以外（飛ばさない）。
make_tree no_m_lines
grep -vE '^- M[0-9]+: ' "$tmp/no_m_lines/.ai/roadmap.md" > "$tmp/no_m_lines.roadmap" || true
mv "$tmp/no_m_lines.roadmap" "$tmp/no_m_lines/.ai/roadmap.md"
run_tree no_m_lines
expect_stop no_m_lines 'M の行の段: 3 行目が「M:」のチケットがあるのに'
record "TC-104 読むチケットがあるのに roadmap.md に - M<n>: の行がないと check.sh が止まる" "$f"

# f. 読むチケットがあるのに roadmap.md がない → 0 以外（飛ばさない）。前の段に掛からないよう、チケットは M1 でない done だけにする。
make_tree no_roadmap
rm "$tmp/no_roadmap/.ai/roadmap.md" "$tmp/no_roadmap/.ai/tickets/YGO-901-example-base.md"
printf '# YGO-907 例の M2 のチケット\n状態: done\nM: M2\n' > "$tmp/no_roadmap/.ai/tickets/YGO-907-example-m2.md"
run_tree no_roadmap
expect_stop no_roadmap 'M の行の段: 3 行目が「M:」のチケットがあるのに'
record "TC-104 読むチケットがあるのに roadmap.md がないと check.sh が止まる" "$f"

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
