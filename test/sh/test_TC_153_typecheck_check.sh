#!/bin/sh
# TC-153（G-096、YGO-230、environment.md §4.1 の 3）: scripts/checks/typecheck.sh は、型の検査（tsc --noEmit）をする。
# 型の誤りがある木（src/・test/・vite.config.ts のどれでも）・コードがあるのに node_modules がない木で、
# 項目とファイルを出して 0 以外で終わる。型の誤りのない木・コードのない木・今のレポジトリでは通る。
# 本物の台本を一時ディレクトリの木に写して子のプロセスで動かす（node_modules は本物へのシンボリックリンク）。
# 何も書かない（動かす前後でファイルの一覧が変わらない）。
# 結果は test-results/sh/test_TC_153_typecheck_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_153_typecheck_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

record() {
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

# typescript がなければ、飛ばさずに失敗として記録する
if [ ! -f "$root/node_modules/typescript/package.json" ]; then
    record "TC-153 node_modules/typescript がある（先に sh scripts/prepare.sh）" "node_modules/typescript がない"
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
    exit 1
fi

# 木: 本物の台本・node_modules（リンク）・型の誤りのない src/ok.ts
make_tree() {
    mkdir -p "$tmp/$1/scripts/checks" "$tmp/$1/src"
    cp "$root/scripts/checks/typecheck.sh" "$tmp/$1/scripts/checks/typecheck.sh"
    ln -s "$root/node_modules" "$tmp/$1/node_modules"
    printf 'export const n: number = 1;\n' > "$tmp/$1/src/ok.ts"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/typecheck.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.out" "$tmp/$1.err")"
    grep -qF 'typecheck: ok' "$tmp/$1.out" || f="${f:+$f / }typecheck: ok が出ない"
}

expect_fail() {
    # $1: 木、$2 以降: 出力（stdout か stderr）に出るはずの文字列
    t=$1
    shift
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        if ! cat "$tmp/$t.out" "$tmp/$t.err" | grep -qF -- "$s"; then
            f="${f:+$f / }「${s}」が出ない"
        fi
    done
    if grep -qF 'typecheck: ok' "$tmp/$t.out"; then
        f="${f:+$f / }typecheck: ok が出ている"
    fi
}

# 1. 型の誤りのない木（tsc が実際に動く）
make_tree good
run_tree good
expect_ok good
record "TC-153 型の誤りのない木で通る" "$f"

# 2. src/ に型の誤り
make_tree bad_src
printf "export const s: number = 'x';\n" > "$tmp/bad_src/src/bad.ts"
run_tree bad_src
expect_fail bad_src 'src/bad.ts' 'TS2322' '型の誤りがある'
record "TC-153 src/ に型の誤りがある木で失敗し、ファイルと TS の番号を出す" "$f"

# 3. test/ だけに型の誤り（Vitest は型を確かめないので、ここで見つける）
make_tree bad_test
mkdir -p "$tmp/bad_test/test"
printf "export const s: number = 'x';\n" > "$tmp/bad_test/test/bad.ts"
run_tree bad_test
expect_fail bad_test 'test/bad.ts' 'TS2322' '型の誤りがある'
record "TC-153 test/ だけに型の誤りがある木で失敗する" "$f"

# 4. 直下の vite.config.ts に型の誤り
make_tree bad_cfg
printf "export const s: number = 'x';\n" > "$tmp/bad_cfg/vite.config.ts"
run_tree bad_cfg
expect_fail bad_cfg 'vite.config.ts' 'TS2322' '型の誤りがある'
record "TC-153 vite.config.ts に型の誤りがある木で失敗する" "$f"

# 5. .js の拡張子つきの import が .ts に解決される（設定の moduleResolution）
make_tree js_import
printf "import { n } from './ok.js';\nexport const m: number = n;\n" > "$tmp/js_import/src/b.ts"
run_tree js_import
expect_ok js_import
record "TC-153 .js の拡張子つきの import が .ts に解決され、通る" "$f"

# 6. コードがあり node_modules がない
make_tree no_modules
rm -f "$tmp/no_modules/node_modules"
run_tree no_modules
expect_fail no_modules 'node_modules/typescript がない'
record "TC-153 コードがあり node_modules がない木で失敗する（飛ばさない）" "$f"

# 7. コードがない
mkdir -p "$tmp/none/scripts/checks"
cp "$root/scripts/checks/typecheck.sh" "$tmp/none/scripts/checks/typecheck.sh"
run_tree none
expect_ok none
record "TC-153 *.ts がない木で通る" "$f"

# 8. 今のレポジトリで通り、何も書かない（.js・.tsbuildinfo もできない）
before=$(find . -path ./node_modules -prune -o -path ./.git -prune -o -path ./test-results -prune -o -type f -print | LC_ALL=C sort | cksum)
rc=0
sh scripts/checks/typecheck.sh > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
after=$(find . -path ./node_modules -prune -o -path ./.git -prune -o -path ./test-results -prune -o -type f -print | LC_ALL=C sort | cksum)
expect_ok repo
[ "$before" = "$after" ] || f="${f:+$f / }動かす前後でファイルの一覧が変わった"
record "TC-153 今のレポジトリで通り、何も書かない" "$f"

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
