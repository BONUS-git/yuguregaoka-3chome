#!/bin/sh
# TC-066（NFR-063、YGO-072、reviews/0004 の R-067、YGO-131）: scripts/check.sh は、テスト（test/ の *.test.ts・*.test.tsx）か
# コード（src/）があり package.json がないときに、テストを飛ばさずに止まる。どちらもないときは、その段では止まらない。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_066_check_requires_package_json.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_066_check_requires_package_json
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg='package.json がないためテストを動かせない'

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

# 1. test/ に *.test.ts があり、package.json がない → 0 以外で、理由を出す。
make_tree tests_only
mkdir -p "$tmp/tests_only/test"
printf '// example\n' > "$tmp/tests_only/test/example.test.ts"
run_tree tests_only
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "$msg" "$tmp/tests_only.out" || f="${f:+$f / }理由の文が出ない"
record "TC-066 test/ に *.test.ts があり package.json がないと check.sh が止まる" "$f"

# 1b. test/ に *.test.tsx（C1 の部品のテスト）だけがあり、package.json がない → 0 以外で、理由を出す（YGO-131）。
make_tree tsx_only
mkdir -p "$tmp/tsx_only/test"
printf '// example\n' > "$tmp/tsx_only/test/example.test.tsx"
run_tree tsx_only
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "$msg" "$tmp/tsx_only.out" || f="${f:+$f / }理由の文が出ない"
record "TC-066 test/ に *.test.tsx だけがあり package.json がないと check.sh が止まる" "$f"

# 2. src/ があり、package.json がない → 0 以外で、理由を出す。
make_tree src_only
mkdir -p "$tmp/src_only/src"
printf 'export {};\n' > "$tmp/src_only/src/example.ts"
run_tree src_only
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF "$msg" "$tmp/src_only.out" || f="${f:+$f / }理由の文が出ない"
record "TC-066 src/ があり package.json がないと check.sh が止まる" "$f"

# 3. テストもコードもない → この段では止まらない（その先の文書の確かめで止まるのは構わない）。
make_tree empty
run_tree empty
f=""
if grep -qF "$msg" "$tmp/empty.out"; then
    f="テストもコードもないのに理由の文が出た"
fi
record "TC-066 テストもコードもないときは package.json の段で止まらない" "$f"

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
