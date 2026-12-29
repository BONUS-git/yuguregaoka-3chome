#!/bin/sh
# TC-156（ADR-0115 の D5、YGO-215、G-140）: scripts/checks/app-shell-layout.sh は、iOS に固有のファイルが app/ の中に閉じ、
# src/ が app/ を読まないことを確かめる。app/ がなく iOS のファイルが外にだけある木・外に iOS のファイルがある木・
# src/ が app/ を読む木で、ファイル名を出して 0 以外で終わる。そろった木・app/ も iOS のファイルもない木・
# src/app.ts を読むだけの木・node_modules と test-results の中だけにある木・今のレポジトリでは通る。
# 本物の台本を一時ディレクトリの木に写して子のプロセスで動かす。何も書かない（動かす前後でファイルが変わらない）。
# 結果は test-results/sh/test_TC_156_app_shell_layout_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_156_app_shell_layout_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"

tmp=$(mktemp -d)
trap 'chmod -R u+rwx "$tmp" 2> /dev/null || true; rm -rf "$tmp"' EXIT INT TERM HUP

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

# そろった木: 本物の殻の雛形と src/ を写す
make_tree() {
    mkdir -p "$tmp/$1/scripts/checks" "$tmp/$1/app"
    cp "$root/scripts/checks/app-shell-layout.sh" "$tmp/$1/scripts/checks/app-shell-layout.sh"
    cp -R "$root/app/ios" "$tmp/$1/app/ios"
    cp -R "$root/src" "$tmp/$1/src"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/app-shell-layout.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'app-shell-layout: ok' "$tmp/$1.out" || f="${f:+$f / }app-shell-layout: ok が出ない"
}

expect_fail() {
    # $1: 木、$2: stderr に出るはずの文字列
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.err" || f="${f:+$f / }「$2」が出ない"
    if grep -qF 'app-shell-layout: ok' "$tmp/$1.out"; then
        f="${f:+$f / }app-shell-layout: ok が出ている"
    fi
}

# 1. そろった木
make_tree good
run_tree good
expect_ok good
record "TC-156 そろった木で通る" "$f"

# 2. app/ も iOS のファイルもない木
mkdir -p "$tmp/none/scripts/checks" "$tmp/none/src"
cp "$root/scripts/checks/app-shell-layout.sh" "$tmp/none/scripts/checks/app-shell-layout.sh"
printf 'export const x = 1;\n' > "$tmp/none/src/a.ts"
run_tree none
expect_ok none
record "TC-156 app/ も iOS のファイルもない木で通る" "$f"

# 3. app/ がなく、外にだけ iOS のファイルがある木
mkdir -p "$tmp/outside/scripts/checks" "$tmp/outside/ios/App"
cp "$root/scripts/checks/app-shell-layout.sh" "$tmp/outside/scripts/checks/app-shell-layout.sh"
printf '// x\n' > "$tmp/outside/ios/App/AppDelegate.swift"
printf '<plist/>\n' > "$tmp/outside/ios/App/Info.plist"
run_tree outside
expect_fail outside 'app/ がないのに、iOS に固有のファイルが外にある'
grep -qF 'ios/App/AppDelegate.swift' "$tmp/outside.err" || f="${f:+$f / }AppDelegate.swift のパスが出ない"
grep -qF 'ios/App/Info.plist' "$tmp/outside.err" || f="${f:+$f / }Info.plist のパスが出ない"
record "TC-156 app/ がなく外にだけ iOS のファイルがある木で失敗し、そのファイル名を出す" "$f"

# 4. src/ に Swift
make_tree swift
mkdir -p "$tmp/swift/src/client"
printf '// x\n' > "$tmp/swift/src/client/Shell.swift"
run_tree swift
expect_fail swift 'src/client/Shell.swift'
record "TC-156 src/ に .swift がある木で失敗し、そのファイル名を出す" "$f"

# 5. 根に Podfile
make_tree pod
printf 'x\n' > "$tmp/pod/Podfile"
run_tree pod
expect_fail pod 'Podfile'
record "TC-156 根に Podfile がある木で失敗する" "$f"

# 6. 根に .xcodeproj
make_tree xcode
mkdir -p "$tmp/xcode/Example.xcodeproj"
run_tree xcode
expect_fail xcode 'Example.xcodeproj'
record "TC-156 根に .xcodeproj がある木で失敗する" "$f"

# 7. src/ が app/ を相対で読む
make_tree rel
mkdir -p "$tmp/rel/src/client"
printf "import x from '../../app/ios/App/Info.plist';\n" > "$tmp/rel/src/client/a.ts"
run_tree rel
expect_fail rel 'src/ が app/ を読んでいる'
grep -qF 'src/client/a.ts' "$tmp/rel.err" || f="${f:+$f / }a.ts のパスが出ない"
record "TC-156 src/ が ../../app/ を読む木で失敗する" "$f"

# 8. src/ が /app/ を読む
make_tree abs
printf 'const p = "/app/ios/App/Info.plist";\n' > "$tmp/abs/src/b.ts"
run_tree abs
expect_fail abs 'src/ が app/ を読んでいる'
record "TC-156 src/ が /app/ を読む木で失敗する" "$f"

# 9. src/app.ts を読むだけ（根の app/ と取り違えない）
make_tree appts
mkdir -p "$tmp/appts/src/client"
printf "import { a } from './app.js';\nimport { b } from '../app.js';\n" > "$tmp/appts/src/client/c.ts"
printf 'export const a = 1;\n' > "$tmp/appts/src/app.ts"
run_tree appts
expect_ok appts
record "TC-156 src/app.ts を読むだけの木で通る（根の app/ と取り違えない）" "$f"

# 10. node_modules と test-results の中だけにある iOS のファイル
make_tree skip
mkdir -p "$tmp/skip/node_modules/pkg" "$tmp/skip/test-results/x"
printf '// x\n' > "$tmp/skip/node_modules/pkg/Foo.swift"
printf '// x\n' > "$tmp/skip/test-results/x/Bar.swift"
chmod 000 "$tmp/skip/test-results"
run_tree skip
chmod 755 "$tmp/skip/test-results"
expect_ok skip
grep -qF 'Permission denied' "$tmp/skip.err" && f="${f:+$f / }Permission denied が出ている"
record "TC-156 node_modules と test-results の中だけにある木で通る（中を読まない）" "$f"

# 11. 今のレポジトリで通り、何も書かない
sum_tree() {
    find . \( -name .git -o -name node_modules -o -path ./test-results \) -prune -o -type f -exec cksum {} + | LC_ALL=C sort | cksum
}
before=$(sum_tree)
rc=0
sh scripts/checks/app-shell-layout.sh > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
after=$(sum_tree)
expect_ok repo
[ "$before" = "$after" ] || f="${f:+$f / }動かす前後でファイルが変わった"
record "TC-156 今のレポジトリで通り、何も書かない" "$f"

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
