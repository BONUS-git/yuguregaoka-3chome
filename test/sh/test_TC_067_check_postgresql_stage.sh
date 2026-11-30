#!/bin/sh
# TC-067（NFR-063、YGO-076）: scripts/check.sh は、migrations/*.sql があり package.json がないとき、
# PostgreSQL のサーバーの道具（initdb・pg_ctl・psql）がないとき、その主版が .ai/environment.md §3.1 の
# PostgreSQL の行の主版と違うときに、飛ばさずに止まる。主版が合えば、その段では止まらない。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす。
# どの木も 4 の段（使い捨ての PostgreSQL）より前で止まるので、PostgreSQL は起こさない。ネットワークは使わない。
# 結果は test-results/sh/test_TC_067_check_postgresql_stage.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_067_check_postgresql_stage
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg_migr='package.json がないため migrations/*.sql を当てられない'
msg_ver='要る主版は 18'
msg_tool=' がない: 検証の環境に PostgreSQL'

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

# 偽の道具を置く: $1 はディレクトリ、$2 は道具の名前、$3 は版。
fake_tool() {
    mkdir -p "$1"
    printf '#!/bin/sh\necho "%s (PostgreSQL) %s"\n' "$2" "$3" > "$1/$2"
    chmod +x "$1/$2"
}

# package.json・ロックファイル・本物の PostgreSQL の行だけの environment.md を置く: $1 は木の名前。
node_tree() {
    make_tree "$1"
    node_major=$(node -p 'process.versions.node.split(".")[0]')
    printf '{"name":"example-tc-067","private":true,"engines":{"node":"%s.x"}}\n' "$node_major" > "$tmp/$1/package.json"
    printf '{"packages":{}}\n' > "$tmp/$1/package-lock.json"
    mkdir -p "$tmp/$1/.ai"
    grep -E '^\| PostgreSQL \| ' "$root/.ai/environment.md" > "$tmp/$1/.ai/environment.md"
}

# 1. migrations/*.sql があり package.json がない → 0 以外で、理由を出す。
make_tree migr_only
mkdir -p "$tmp/migr_only/migrations"
printf -- '-- example\n' > "$tmp/migr_only/migrations/0001_example.sql"
run_tree migr_only
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "$msg_migr" "$tmp/migr_only.out" || f="${f:+$f / }理由の文が出ない"
record "TC-067 migrations/*.sql があり package.json がないと check.sh が止まる" "$f"

# 2. initdb の主版が 17 → 0 以外で、要る主版を出す。
node_tree v17
fake_tool "$tmp/v17/bin" initdb 17.4
fake_tool "$tmp/v17/bin" pg_ctl 18.0
fake_tool "$tmp/v17/bin" psql 18.0
rc=0
PATH="$tmp/v17/bin:$PATH" sh "$tmp/v17/scripts/check.sh" > "$tmp/v17.out" 2>&1 || rc=$?
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "$msg_ver" "$tmp/v17.out" || f="${f:+$f / }要る主版の文が出ない"
grep -qF 'initdb の PostgreSQL の主版が 17' "$tmp/v17.out" || f="${f:+$f / }initdb の主版の文が出ない"
[ -z "$f" ] || cat "$tmp/v17.out" >&2
record "TC-067 initdb の主版が 18 でないと check.sh が止まる" "$f"

# 3. 3 つとも主版 18 → 道具と主版の段では止まらない（その先の段で止まるのは構わない）。
node_tree v18
fake_tool "$tmp/v18/bin" initdb 18.0
fake_tool "$tmp/v18/bin" pg_ctl 18.0
fake_tool "$tmp/v18/bin" psql 18.0
rc=0
PATH="$tmp/v18/bin:$PATH" sh "$tmp/v18/scripts/check.sh" > "$tmp/v18.out" 2>&1 || rc=$?
f=""
if grep -qF "$msg_ver" "$tmp/v18.out" || grep -qF "$msg_tool" "$tmp/v18.out" \
    || grep -qF '要る主版を読めない' "$tmp/v18.out"; then
    f="主版が合うのに道具と主版の段で止まった"
fi
record "TC-067 主版が 18 なら道具と主版の段で止まらない" "$f"

# 4. initdb がない → 0 以外で、理由を出す。PATH には check.sh がその段までに使う道具と、偽の pg_ctl・psql だけを置く。
node_tree no_initdb
nb="$tmp/no_initdb/bin"
mkdir -p "$nb"
for c in dirname find head sed grep node; do
    p=$(command -v "$c")
    ln -s "$p" "$nb/$c"
done
fake_tool "$nb" pg_ctl 18.0
fake_tool "$nb" psql 18.0
rc=0
PATH="$nb" /bin/sh "$tmp/no_initdb/scripts/check.sh" > "$tmp/no_initdb.out" 2>&1 || rc=$?
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "initdb$msg_tool" "$tmp/no_initdb.out" || f="${f:+$f / }initdb がないの文が出ない"
record "TC-067 initdb がないと check.sh が止まる" "$f"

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
