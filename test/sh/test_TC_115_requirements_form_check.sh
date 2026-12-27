#!/bin/sh
# TC-115（NFR-102、REQ-079、YGO-198、G-127）: scripts/checks/requirements-form.sh は、§1〜§4 の見出しがない木・印のない行・
# 囲みの中にだけある見出し・`## 10.` だけの木・1 行につながった 2 つの行・FR・NFR の行が 0 行の木・入力のファイルがない木で、
# 0 以外で終わる。一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_115_requirements_form_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_115_requirements_form_check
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

# 木を作る: 台本と、§1〜§4・表のそろった requirements.md を置く。
make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/requirements-form.sh" "$d/scripts/checks/requirements-form.sh"
    printf '%s\n' \
        '# 題' '' \
        '## 1. 目的' '' \
        '## 2. 範囲' '' \
        '## 3. 用語' '' \
        '## 4. 要求' '' \
        '| ID | 要求 | 区分 |' \
        '|---|---|---|' \
        '| FR-001 | 例 | [explicit] |' \
        '| FR-002 | 例 | [inferred] |' \
        '| NFR-001 | 例 | [assumed] |' > "$d/.ai/requirements.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/requirements-form.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    # $1: 木、$2 以降: stderr に出るはずの文字列
    t="$1"; shift
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$t.err" || f="${f:+$f / }「$s」が出ない"
    done
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'requirements-form: ok' "$tmp/$1.out" || f="${f:+$f / }requirements-form: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-115 そろった木で通り、何も書かない" "$f"

# 2. §3 の見出しがない。
make_tree no_sec3
printf '%s\n' \
    '## 1. 目的' '## 2. 範囲' '## 4. 要求' \
    '| FR-001 | 例 | [explicit] |' > "$tmp/no_sec3/.ai/requirements.md"
run_tree no_sec3
expect_fail no_sec3 '見出しがない: ## 3.'
record "TC-115 §3 の見出しがない木で失敗し、見出しを出す" "$f"

# 3. 印のない行。
make_tree no_mark
printf '%s\n' \
    '## 1. 目的' '## 2. 範囲' '## 3. 用語' '## 4. 要求' \
    '| FR-001 | 例 | [explicit] |' \
    '| NFR-001 | 例 | 区分なし |' > "$tmp/no_mark/.ai/requirements.md"
run_tree no_mark
expect_fail no_mark '印のない行' 'NFR-001'
record "TC-115 印のない行がある木で失敗し、番号を出す" "$f"

# 4. ## 3. が囲みの中にだけある。
make_tree fenced
printf '%s\n' \
    '## 1. 目的' '## 2. 範囲' '```' '## 3. 用語' '```' '## 4. 要求' \
    '| FR-001 | 例 | [explicit] |' > "$tmp/fenced/.ai/requirements.md"
run_tree fenced
expect_fail fenced '見出しがない: ## 3.'
record "TC-115 §3 の見出しが囲みの中にだけある木で失敗する" "$f"

# 5. ## 10. だけで ## 1. がない。
make_tree ten
printf '%s\n' \
    '## 10. 付録' '## 2. 範囲' '## 3. 用語' '## 4. 要求' \
    '| FR-001 | 例 | [explicit] |' > "$tmp/ten/.ai/requirements.md"
run_tree ten
expect_fail ten '見出しがない: ## 1.'
record "TC-115 ## 10. だけで ## 1. がない木で失敗する" "$f"

# 6. 1 行につながった 2 つの行。
make_tree joined
printf '%s\n' \
    '## 1. 目的' '## 2. 範囲' '## 3. 用語' '## 4. 要求' \
    '| FR-001 | 例 | [explicit] || FR-002 | 例 | なし |' > "$tmp/joined/.ai/requirements.md"
run_tree joined
expect_fail joined '1 行に 2 つの行'
record "TC-115 2 つの行がつながった木で失敗する" "$f"

# 7. FR・NFR の行が 0 行。
make_tree empty
printf '%s\n' \
    '## 1. 目的' '## 2. 範囲' '## 3. 用語' '## 4. 要求' \
    '| ID | 要求 | 区分 |' '|---|---|---|' > "$tmp/empty/.ai/requirements.md"
run_tree empty
expect_fail empty 'FR・NFR の行がない'
record "TC-115 FR・NFR の行が 0 行の木で失敗する" "$f"

# 8. requirements.md がない。
make_tree no_file
rm "$tmp/no_file/.ai/requirements.md"
run_tree no_file
expect_fail no_file 'requirements.md'
record "TC-115 requirements.md がない木で失敗する（飛ばさない）" "$f"

# 9. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/requirements-form.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'requirements-form: ok' "$tmp/repo.out" || f="${f:+$f / }requirements-form: ok が出ない"
record "TC-115 今のレポジトリで台本が通る" "$f"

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
