#!/bin/sh
# TC-128（ADR-0115 の D4・D5、YGO-214、G-140）: scripts/checks/ios-shell.sh は、iOS の殻の雛形と build.sh の形を確かめる。
# app/ios/ と build.sh の片方だけがある木・要るファイルの欠け・署名の値・配布の命令・署名の鍵・Swift の URL の文字列・
# .gitignore の行の欠けで、項目とファイルを出して 0 以外で終わる。どちらもない木・そろった木・今のレポジトリでは通る。
# 本物の台本を一時ディレクトリの木に写して子のプロセスで動かす。何も書かない（動かす前後でファイルが変わらない）。
# 結果は test-results/sh/test_TC_128_ios_shell_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_128_ios_shell_check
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

# そろった木: 本物の殻・build.sh・.gitignore を写す
make_tree() {
    mkdir -p "$tmp/$1/scripts/checks" "$tmp/$1/app"
    cp "$root/scripts/checks/ios-shell.sh" "$tmp/$1/scripts/checks/ios-shell.sh"
    cp "$root/scripts/build.sh" "$tmp/$1/scripts/build.sh"
    cp -R "$root/app/ios" "$tmp/$1/app/ios"
    cp "$root/.gitignore" "$tmp/$1/.gitignore"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/ios-shell.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'ios-shell: ok' "$tmp/$1.out" || f="${f:+$f / }ios-shell: ok が出ない"
}

expect_fail() {
    # $1: 木、$2: stderr に出るはずの文字列
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.err" || f="${f:+$f / }「$2」が出ない"
    if grep -qF 'ios-shell: ok' "$tmp/$1.out"; then
        f="${f:+$f / }ios-shell: ok が出ている"
    fi
}

# 1. そろった木
make_tree good
run_tree good
expect_ok good
record "TC-128 そろった木で通る" "$f"

# 2. どちらもない木
mkdir -p "$tmp/none/scripts/checks"
cp "$root/scripts/checks/ios-shell.sh" "$tmp/none/scripts/checks/ios-shell.sh"
run_tree none
expect_ok none
record "TC-128 app/ios/ も build.sh もない木で通る" "$f"

# 3. build.sh だけ
make_tree only_build
rm -rf "$tmp/only_build/app/ios"
run_tree only_build
expect_fail only_build 'app/ios/ がない'
record "TC-128 build.sh だけがある木で失敗する（飛ばさない）" "$f"

# 4. app/ios だけ
make_tree only_dir
rm -f "$tmp/only_dir/scripts/build.sh"
run_tree only_dir
expect_fail only_dir 'scripts/build.sh がない'
record "TC-128 app/ios/ だけがある木で失敗する（飛ばさない）" "$f"

# 5. ファイルの欠け
make_tree missing
rm -f "$tmp/missing/app/ios/App/BundleSchemeHandler.swift"
run_tree missing
expect_fail missing 'app/ios/App/BundleSchemeHandler.swift'
record "TC-128 要るファイルが欠けた木で失敗し、そのファイル名を出す" "$f"

# 6. 署名の値（偽の値）
make_tree team
grep -v 'DEVELOPMENT_TEAM' "$tmp/team/app/ios/project.yml" > "$tmp/team/p.new"
printf '    DEVELOPMENT_TEAM: ABCDE12345\n' >> "$tmp/team/p.new"
mv "$tmp/team/p.new" "$tmp/team/app/ios/project.yml"
run_tree team
expect_fail team '署名の値がある'
record "TC-128 project.yml に署名のチームの値がある木で失敗する" "$f"

# 7. 署名なしの印の欠け
make_tree no_flag
grep -v 'CODE_SIGNING_ALLOWED' "$tmp/no_flag/app/ios/project.yml" > "$tmp/no_flag/p.new"
mv "$tmp/no_flag/p.new" "$tmp/no_flag/app/ios/project.yml"
run_tree no_flag
expect_fail no_flag 'CODE_SIGNING_ALLOWED: NO がない'
record "TC-128 project.yml に CODE_SIGNING_ALLOWED: NO がない木で失敗する" "$f"

# 8. build.sh に配布の命令
make_tree dist
printf 'xcodebuild -allowProvisioningUpdates build\n' >> "$tmp/dist/scripts/build.sh"
run_tree dist
expect_fail dist '署名の ID か配布の命令がある'
record "TC-128 build.sh に -allowProvisioningUpdates がある木で失敗する" "$f"

# 9. build.sh に署名の ID
make_tree ident
printf 'xcodebuild CODE_SIGN_IDENTITY=Example build\n' >> "$tmp/ident/scripts/build.sh"
run_tree ident
expect_fail ident '署名の ID か配布の命令がある'
record "TC-128 build.sh に署名の ID がある木で失敗する" "$f"

# 10. build.sh にシミュレータの指定がない
make_tree no_sdk
grep -v -e '-sdk iphonesimulator' "$tmp/no_sdk/scripts/build.sh" > "$tmp/no_sdk/b.new"
mv "$tmp/no_sdk/b.new" "$tmp/no_sdk/scripts/build.sh"
run_tree no_sdk
expect_fail no_sdk '-sdk iphonesimulator がない'
record "TC-128 build.sh に -sdk iphonesimulator がない木で失敗する" "$f"

# 11. プロファイル
make_tree prov
printf 'x\n' > "$tmp/prov/app/ios/Example.mobileprovision"
run_tree prov
expect_fail prov 'Example.mobileprovision'
record "TC-128 app/ に .mobileprovision がある木で失敗し、そのファイル名を出す" "$f"

# 12. Swift の URL の文字列（偽のホスト）
make_tree url
printf '// https://example.invalid/\n' >> "$tmp/url/app/ios/App/AppDelegate.swift"
run_tree url
expect_fail url 'Swift に URL の文字列がある'
record "TC-128 Swift に https:// の文字列がある木で失敗する" "$f"

# 13. .gitignore の行の欠け
make_tree ignore
grep -vxF 'app/ios/build/' "$tmp/ignore/.gitignore" > "$tmp/ignore/g.new"
mv "$tmp/ignore/g.new" "$tmp/ignore/.gitignore"
run_tree ignore
expect_fail ignore 'app/ios/build/'
record "TC-128 .gitignore の行が欠けた木で失敗する" "$f"

# 14. 今のレポジトリで通り、何も書かない
before=$(cat scripts/checks/ios-shell.sh scripts/build.sh .gitignore | cksum; find app/ios -type f | LC_ALL=C sort | xargs cat | cksum)
rc=0
sh scripts/checks/ios-shell.sh > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
after=$(cat scripts/checks/ios-shell.sh scripts/build.sh .gitignore | cksum; find app/ios -type f | LC_ALL=C sort | xargs cat | cksum)
expect_ok repo
[ "$before" = "$after" ] || f="${f:+$f / }動かす前後でファイルが変わった"
record "TC-128 今のレポジトリで通り、何も書かない" "$f"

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
