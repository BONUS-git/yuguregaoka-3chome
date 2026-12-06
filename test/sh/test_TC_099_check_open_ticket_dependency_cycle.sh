#!/bin/sh
# TC-099（NFR-063、YGO-166、R-098）: scripts/check.sh は、2 行目が「状態: open」のチケットの、見出しに「依存」または「前に要」を
# 含む「## 」の節（「## 依存」のほかの箇条・「## 前に要らない関係」・ほかの名前の節を含む）に書いた YGO-NNN（自分を除く）を
# すべて前に要る関係として読み、open のチケットのあいだで循環するとき、循環する ID を出して止まる（YGO-161 で解いた形）。
# M と roadmap.md §4 の表の行に依らず、表に行のない M2 の open のチケットも読む。相手が done のとき、待つ側を役割の名前
# （「子 H」など）で書いたときは止まらない。
# 一時ディレクトリに偽の ID（YGO-9xx・TC-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_099_check_open_ticket_dependency_cycle.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_099_check_open_ticket_dependency_cycle
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
# この段の文の目印。
mark='YGO-166、R-098'
# D の段（YGO-148）の文の目印。どの木も D の段は通す。
dmark='YGO-148、G-100'
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 木の中のチケットを書く: $1 は木の名前、$2 はファイルの名前（.md を除く）、$3 は「## 依存」から後の本文、
# $4 は状態（省くと open）、$5 は M（省くと M1）。
put_ticket() {
    id=$(printf '%s\n' "$2" | cut -c1-7)
    printf '# %s 例のチケット\n状態: %s\nM: %s\n\n## 目的\n例。\n\n%s' "$id" "${4:-open}" "${5:-M1}" "$3" > "$tmp/$1/.ai/tickets/$2.md"
}

# 組み合わせの木を作る: $1 は木の名前。表は YGO-901（—）→ YGO-902（YGO-901）→ YGO-903（YGO-902）の一方向。
# 依存の節はどれも表の列と同じにする（D の段を通す）。テストは表にない TC-999 だけに置き、TC-087・TC-088 の段には掛からない。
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

# 止まることを確かめる: $1 は木の名前、残りは出るはずの文。D の段を通り、この段の文で止まり、次の段に進んでいないこと。
expect_stop() {
    f=""
    tree=$1
    shift
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$mark" "$tmp/$tree.out" || f="${f:+$f / }この段の文が出ない"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$tree.out" || f="${f:+$f / }「${s}」が出ない"
    done
    if grep -qF -- "$dmark" "$tmp/$tree.out"; then
        f="${f:+$f / }D の段で止まった"
    fi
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

# 0. 依存の節がどれも一方向 → この段では止まらない。
make_tree one_way
run_tree one_way
expect_pass one_way
record "TC-099 open のチケットの依存にかかる節が一方向ならこの段で止まらない" "$f"

# a. YGO-902 の「## 前に要らない関係」の節に、YGO-902 を待つ YGO-903 の ID がある → 0 以外で、両方の ID を出す。
make_tree not_needed_section
put_ticket not_needed_section YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901

## 前に要らない関係
- YGO-903（このチケットを待つ）
'
run_tree not_needed_section
expect_stop not_needed_section '循環している: YGO-902 YGO-903'
record "TC-099 前に要らない関係の節の逆向きの ID で open のチケットが循環すると check.sh が止まる" "$f"

# b. YGO-902 の「## 依存」の節の、前に要るチケットでないほかの箇条に YGO-903 がある → 0 以外。
make_tree other_item
put_ticket other_item YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901
- YGO-903 はこのチケットを待つ。
'
run_tree other_item
expect_stop other_item '循環している: YGO-902 YGO-903'
record "TC-099 依存の節のほかの箇条の逆向きの ID で open のチケットが循環すると check.sh が止まる" "$f"

# c. 見出しに「依存」を含むほかの名前の節（YGO-161 の形）に YGO-903 がある（YGO-901 → YGO-903 → YGO-902 → YGO-901）→ 0 以外。
make_tree other_heading
put_ticket other_heading YGO-901-example-base '## 依存
- 前に要るチケット: なし

## 仕分けの依存の関係に例を足す理由と照合
- 子の説明: YGO-903（例）
'
run_tree other_heading
expect_stop other_heading '循環している: YGO-901 YGO-902 YGO-903'
record "TC-099 見出しに依存を含むほかの節の ID で 3 枚の open のチケットが循環すると check.sh が止まる" "$f"

# d. 表に行のない M2 の open のチケット YGO-904・YGO-905 の依存の節が互いを指す → 0 以外（M と表の行に依らない）。
make_tree m2_tickets
put_ticket m2_tickets YGO-904-example-later '## 依存
- 前に要るチケット: YGO-905
' open M2
put_ticket m2_tickets YGO-905-example-later '## 依存
- 前に要るチケット: YGO-904
' open M2
run_tree m2_tickets
expect_stop m2_tickets '循環している: YGO-904 YGO-905'
record "TC-099 表に行のない M2 の open のチケットが循環しても check.sh が止まる" "$f"

# e. a と同じ逆向きの ID でも、相手の YGO-903 が done なら、この段では止まらない（done のチケットは読まない）。
make_tree other_done
put_ticket other_done YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901

## 前に要らない関係
- YGO-903（このチケットを待つ）
'
put_ticket other_done YGO-903-example-next '## 依存
- 前に要るチケット: YGO-902
' done
run_tree other_done
expect_pass other_done
record "TC-099 逆向きの ID の相手が done ならこの段で止まらない" "$f"

# f. 待つ側を ID でなく役割の名前で書く（「子 H」）→ この段では止まらない。
make_tree role_names
put_ticket role_names YGO-902-example-fr '## 依存
- 前に要るチケット: YGO-901
- 子 H はこのチケットを待つ。

## 前に要らない関係
- 子 H（このチケットを待つ）
'
run_tree role_names
expect_pass role_names
record "TC-099 待つ側を役割の名前で書けばこの段で止まらない" "$f"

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
