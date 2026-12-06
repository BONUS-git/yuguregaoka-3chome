#!/bin/sh
# TC-091（NFR-063、YGO-148、G-100）: scripts/check.sh は、.ai/roadmap.md §4 の M1 の表の行のチケットの「## 依存」の節の
# 「- 前に要るチケット」の箇条（その行と、その下の字下げした行）の YGO-NNN（自分を除く）の集まりが、表の前に要るチケットの
# 列の集まりと違うとき、その ID を出して止まる。表の行のチケットのあいだで前に要る関係が循環するときも、循環する ID を出して止まる。
# 行のチケットのファイルがない・2 つある・「## 依存」の節がない、表がないのに M1 のチケットがあるときも止まる（飛ばさない）。
# 「待つもの」の箇条・説明の箇条・「## 前に要らない関係」の節にだけ別の ID があっても、前に要るチケットの箇条が列と同じなら止まらない。
# 一時ディレクトリに偽の ID（YGO-9xx・TC-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_091_check_ticket_dependency_sections.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_091_check_ticket_dependency_sections
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段の文の目印。
mark='YGO-148、G-100'
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 木の中のチケットを書く: $1 は木の名前、$2 はファイルの名前（.md を除く）、$3 は「## 依存」から後の本文、
# $4 は状態（省くと open）。
put_ticket() {
    id=$(printf '%s\n' "$2" | cut -c1-7)
    printf '# %s 例のチケット\n状態: %s\nM: M1\n\n## 目的\n例。\n\n%s' "$id" "${4:-open}" "$3" > "$tmp/$1/.ai/tickets/$2.md"
}

# 組み合わせの木を作る: $1 は木の名前。表は YGO-901（—）→ YGO-902（YGO-901）→ YGO-903（YGO-902）の一方向。
# 依存の節はどれも表の列と同じにする。テストは表にない TC-999 だけに置き、TC-087・TC-088 の段には掛からない。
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
| YGO-902 | FR-901（例） | TC-902 | YGO-901 |
| YGO-903 | FR-902（例） | TC-903 | YGO-902 |

### 受け入れ条件
EOF
    put_ticket "$1" YGO-901-example-base '## 依存
- 前に要るチケット: なし
'
    put_ticket "$1" YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901
'
    put_ticket "$1" YGO-903-example-next '## 依存
- 前に要るチケット: YGO-902
'
    printf '// example\n' > "$tmp/$1/test/test_TC_999_example_subject.test.ts"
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

# 止まることを確かめる: $1 は木の名前、残りは出るはずの文。この段の文で止まり、次の段に進んでいないこと。
expect_stop() {
    f=""
    tree=$1
    shift
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$mark" "$tmp/$tree.out" || f="${f:+$f / }この段の文が出ない"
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
    if grep -qF -- "$mark" "$tmp/$1.out"; then
        f="この段の文が出た"
    fi
    grep -qF -- "$next" "$tmp/$1.out" || f="${f:+$f / }次の段まで進まない"
}

# 0. 依存の節がどれも表の列と同じ → この段では止まらない。
make_tree same
run_tree same
expect_pass same
record "TC-091 依存の節の前に要るチケットが表の列と同じならこの段で止まらない" "$f"

# a. YGO-902 の依存の節に、表の列にない YGO-998 がある → 0 以外で、YGO-902 と YGO-998 を出す。
make_tree extra_id
put_ticket extra_id YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901・YGO-998
'
run_tree extra_id
expect_stop extra_id 'YGO-902 の依存の節の前に要るチケットが roadmap.md §4 の表の列と違う' '節にだけある: YGO-998'
record "TC-091 依存の節に表の列にない ID があると check.sh が止まりその ID を出す" "$f"

# b. 表の列にある YGO-902 が YGO-903 の依存の節（前に要るチケットの箇条）にない → 0 以外で、YGO-903 と YGO-902 を出す。
make_tree missing_id
put_ticket missing_id YGO-903-example-next '## 依存
- 待つもの: YGO-902 の done（前に要るチケットの箇条ではない）
'
run_tree missing_id
expect_stop missing_id 'YGO-903 の依存の節の前に要るチケットが roadmap.md §4 の表の列と違う' '列にだけある: YGO-902'
record "TC-091 表の列にある ID が依存の節にないと check.sh が止まる" "$f"

# c. YGO-902 と YGO-903 の依存の節が互いを指す（表の列は一方向）→ 0 以外で、両方の ID を循環として出す。
make_tree mutual
put_ticket mutual YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901・YGO-903
'
run_tree mutual
expect_stop mutual '循環している: YGO-902 YGO-903'
record "TC-091 2 枚のチケットの依存の節が互いを指すと表の列が一方向でも check.sh が止まり両方の ID を出す" "$f"

# c2. 字下げした項目で 3 枚が循環する（YGO-901 → YGO-903 → YGO-902 → YGO-901）→ 0 以外で、3 つの ID を出す。
make_tree three_cycle
put_ticket three_cycle YGO-901-example-base '## 依存
- 前に要るチケット（どれも done を待つ）:
  - YGO-903（例）
'
run_tree three_cycle
expect_stop three_cycle '循環している: YGO-901 YGO-902 YGO-903'
record "TC-091 字下げした項目で 3 枚のチケットが循環すると check.sh が止まる" "$f"

# f. 字下げした項目の ID も前に要るチケットとして読む（列にない YGO-998 が字下げした行にある）→ 0 以外。
make_tree indented_extra
put_ticket indented_extra YGO-903-example-next '## 依存
- 前に要るチケット（どれも done を待つ）:
  - YGO-902（例）
  - YGO-998（例）
'
run_tree indented_extra
expect_stop indented_extra 'YGO-903 の依存の節の前に要るチケットが roadmap.md §4 の表の列と違う' '節にだけある: YGO-998'
record "TC-091 前に要るチケットの箇条の字下げした行の ID も読み表の列と違えば check.sh が止まる" "$f"

# d1. 表の行の YGO-902 のチケットのファイルがない → 0 以外。
make_tree no_file
rm "$tmp/no_file/.ai/tickets/YGO-902-example-fr.md"
run_tree no_file
expect_stop no_file '.ai/tickets/YGO-902-*.md が 1 つでない（0 個）'
record "TC-091 表の行のチケットのファイルがないと check.sh が止まる" "$f"

# d2. 表の行の YGO-902 のチケットのファイルが 2 つある → 0 以外。
make_tree two_files
put_ticket two_files YGO-902-example-copy '## 依存
- 前に要るチケット: YGO-901
'
run_tree two_files
expect_stop two_files '.ai/tickets/YGO-902-*.md が 1 つでない（2 個）'
record "TC-091 表の行のチケットのファイルが 2 つあると check.sh が止まる" "$f"

# d3. 表の行の YGO-903 のチケットに「## 依存」の節がない → 0 以外。
make_tree no_section
put_ticket no_section YGO-903-example-next '## 範囲
- 前に要るチケット: YGO-902
'
run_tree no_section
expect_stop no_section 'YGO-903-example-next.md に「## 依存」の節がない'
record "TC-091 表の行のチケットに依存の節がないと check.sh が止まる" "$f"

# e. 「待つもの」に YGO-062・YGO-078、説明の箇条と「## 前に要らない関係」の節に YGO-997 があっても、
#    前に要るチケットの箇条（字下げした項目と自分の ID を含む）が表の列と同じなら、この段では止まらない。
#    YGO-997 はファイルのないチケットにする（木の YGO-903 にすると、YGO-903 → YGO-902 と合わせて E の段（TC-099）の
#    循環になり、この段のあとで止まる。YGO-166）。この段がこれらの箇条を読めば、列にない YGO-997 で止まる。
make_tree other_items
put_ticket other_items YGO-902-example-fr '## 依存
- 全体の順: YGO-901 → YGO-902（このチケット）→ YGO-997。
- 前に要るチケット（どれも done を待つ）:
  - YGO-901（例の土台。YGO-902 はこれを使う）

- 待つもの:
  - YGO-062・YGO-078（どのチケットも待つ）
- YGO-997 はこのチケットを待つ。

## 前に要らない関係
- YGO-997（このチケットを待つ）
'
run_tree other_items
expect_pass other_items
record "TC-091 待つものと前に要らない関係の節にだけ別の ID があっても前に要るチケットが列と同じならこの段で止まらない" "$f"

# g. 表（roadmap.md）がないのに、3 行目が「M: M1」のチケットがある → 0 以外。
#    TC-088 の段（テストがあるのに表がない）と TC-098 の段（M1 の open のチケットがあるのに表がない）に先に掛からないよう、
#    テストを除き、チケットを done にする。
make_tree no_table
rm "$tmp/no_table/.ai/roadmap.md" "$tmp/no_table/test/test_TC_999_example_subject.test.ts"
for t in YGO-901-example-base YGO-902-example-fr YGO-903-example-next; do
    put_ticket no_table "$t" '## 依存
- 前に要るチケット: なし
' done
done
run_tree no_table
expect_stop no_table 'は M1 のチケットなのに、.ai/roadmap.md §4 に'
record "TC-091 表がないのに M1 のチケットがあると check.sh が止まる" "$f"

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
