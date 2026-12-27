#!/bin/sh
# TC-105（NFR-093、REQ-001、YGO-187、G-126）: scripts/checks/project-name.sh は、原文の題が引用（「」の中）と
# brief-map の表の 1 列目のほかにあるとき・title に名前がないとき・index.html がないとき、0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_105_project_name_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_105_project_name_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
title='夕暮ヶ丘三丁目'
p1='昭和'
pat="${p1}SNS"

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

# 木を作る: 台本と、名前の入った index.html を置く。
make_tree() {
    mkdir -p "$tmp/$1/scripts/checks"
    cp "$root/scripts/checks/project-name.sh" "$tmp/$1/scripts/checks/project-name.sh"
    printf '<html><head><title>%s</title></head></html>\n' "$title" > "$tmp/$1/index.html"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/project-name.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    # $1: 木、$2: stderr に出るはずの文字列（空なら見ない）
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    if [ -n "$2" ]; then
        grep -qF -- "$2" "$tmp/$1.err" || f="${f:+$f / }「$2」が出ない"
    fi
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc"
    grep -qF 'project-name: ok' "$tmp/$1.out" || f="${f:+$f / }project-name: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. 「」の中だけ。除外の場所には引用の外の当たりを置く。何も書かない。
make_tree quoted
printf '原文の題は「%s（仮）」だった。\n' "$pat" > "$tmp/quoted/README.md"
mkdir -p "$tmp/quoted/.ai" "$tmp/quoted/node_modules/x" "$tmp/quoted/test-results"
printf '%s\n' "$pat" > "$tmp/quoted/.ai/brief.md"
printf '%s\n' "$pat" > "$tmp/quoted/node_modules/x/a.txt"
printf '%s\n' "$pat" > "$tmp/quoted/test-results/a.txt"
before=$(snapshot quoted)
run_tree quoted
after=$(snapshot quoted)
expect_ok quoted
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-105 「」の中だけの木で通り、何も書かない" "$f"

# 2. brief-map の表の 1 列目だけ。
make_tree map_col1
mkdir -p "$tmp/map_col1/.ai"
printf '| 構想の見出し | 受ける行 |\n|---|---|\n| %s（仮） | REQ-001 |\n' "$pat" > "$tmp/map_col1/.ai/brief-map.md"
run_tree map_col1
expect_ok map_col1
record "TC-105 brief-map の表の 1 列目だけの木で通る" "$f"

# 3. README の引用の外。
make_tree outside
printf '名前は%s。\n' "$pat" > "$tmp/outside/README.md"
run_tree outside
expect_fail outside 'README.md:1'
record "TC-105 引用の外に原文の題がある木で失敗し、ファイルと行を出す" "$f"

# 4. 「原文」と閉じたあとに題がある。
make_tree after_close
printf '「原文」の題は%s。\n' "$pat" > "$tmp/after_close/README.md"
run_tree after_close
expect_fail after_close 'README.md:1'
record "TC-105 「」を閉じたあとに題がある木で失敗する" "$f"

# 5. brief-map の 2 列目。
make_tree map_col2
mkdir -p "$tmp/map_col2/.ai"
printf '| 構想の見出し | 受ける行 |\n|---|---|\n| 例 | %s |\n' "$pat" > "$tmp/map_col2/.ai/brief-map.md"
run_tree map_col2
expect_fail map_col2 'brief-map.md:3'
record "TC-105 brief-map の 2 列目に題がある木で失敗する" "$f"

# 6. index.html の title に名前がない。
make_tree no_title_name
printf '<html><head><title>例</title></head></html>\n' > "$tmp/no_title_name/index.html"
run_tree no_title_name
expect_fail no_title_name 'index.html'
record "TC-105 index.html の title に名前がない木で失敗し、index.html を出す" "$f"

# 7. index.html がない。
make_tree no_index
rm "$tmp/no_index/index.html"
run_tree no_index
expect_fail no_index 'index.html'
record "TC-105 index.html がない木で失敗する（飛ばさない）" "$f"

# 8. モックの HTML の title に名前がない。
make_tree mock_bad
mkdir -p "$tmp/mock_bad/.ai/design/mock/x"
printf '<html><head><title>例</title></head></html>\n' > "$tmp/mock_bad/.ai/design/mock/x/page.html"
run_tree mock_bad
expect_fail mock_bad '.ai/design/mock/x/page.html'
record "TC-105 モックの HTML の title に名前がない木で失敗し、そのパスを出す" "$f"

# 9. src/client の document.title の代入に名前がない。
make_tree doc_title
mkdir -p "$tmp/doc_title/src/client"
printf 'document.title = "例";\n' > "$tmp/doc_title/src/client/a.ts"
run_tree doc_title
expect_fail doc_title 'src/client/a.ts'
record "TC-105 document.title の代入に名前がない木で失敗する" "$f"

# 10. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/project-name.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'project-name: ok' "$tmp/repo.out" || f="${f:+$f / }project-name: ok が出ない"
record "TC-105 今のレポジトリで台本が通る" "$f"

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
