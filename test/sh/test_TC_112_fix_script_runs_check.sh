#!/bin/sh
# TC-112（NFR-098、REQ-053、YGO-195、G-127）: scripts/checks/fix-script-runs.sh は、scripts/checks/ を動かす行のない木・
# 台本を飛ばす形（.sh・.py）・失敗を飲む形・テストのない台本・再発防止が挙げる台本かテストがない木・入力のない木で 0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の check.sh と台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_112_fix_script_runs_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_112_fix_script_runs_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
chk="scripts/checks/fix-script-runs.sh"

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

# そろった木: 本物の check.sh と台本、例の台本、両方を挙げるテスト、再発防止が両方を挙げる retros.md。
make_tree() {
    mkdir -p "$tmp/$1/scripts/checks" "$tmp/$1/test/sh" "$tmp/$1/.ai"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    cp "$root/$chk" "$tmp/$1/$chk"
    printf '#!/bin/sh\n: example\n' > "$tmp/$1/scripts/checks/example.sh"
    printf '# scripts/checks/example.sh scripts/checks/fix-script-runs.sh\n' > "$tmp/$1/test/sh/test_TC_901_example.sh"
    printf '## 失敗\n- **再発防止**\n  - scripts/checks/example.sh と test/sh/test_TC_901_example.sh を動かす。\n- **次**\n' > "$tmp/$1/.ai/retros.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/$chk" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    if [ -n "$2" ]; then
        grep -qF -- "$2" "$tmp/$1.err" || f="${f:+$f / }「$2」が出ない"
    fi
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'fix-script-runs: ok' "$tmp/$1.out" || f="${f:+$f / }fix-script-runs: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
make_tree ok
before=$(snapshot ok)
run_tree ok
after=$(snapshot ok)
expect_ok ok
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-112 そろった木で通り、何も書かない" "$f"

# 2. 動かす行がない。
make_tree no_line
grep -v 'scripts/checks/' "$root/scripts/check.sh" > "$tmp/no_line/scripts/check.sh"
run_tree no_line
expect_fail no_line '動かす行がない'
record "TC-112 scripts/checks/ を動かす行のない木で失敗する" "$f"

# 3. .sh を飛ばす。
make_tree skip_sh
sed 's/sh "\$c" ;;/: ;;/' "$root/scripts/check.sh" > "$tmp/skip_sh/scripts/check.sh"
cmp -s "$root/scripts/check.sh" "$tmp/skip_sh/scripts/check.sh" && echo "FAIL: skip_sh の置き換えが効かない" >&2
run_tree skip_sh
expect_fail skip_sh '飛ばす形'
record "TC-112 .sh の台本を飛ばす形の木で失敗する" "$f"

# 4. .py を飛ばす。
make_tree skip_py
sed 's/python3 "\$c" ;;/: ;;/' "$root/scripts/check.sh" > "$tmp/skip_py/scripts/check.sh"
cmp -s "$root/scripts/check.sh" "$tmp/skip_py/scripts/check.sh" && echo "FAIL: skip_py の置き換えが効かない" >&2
run_tree skip_py
expect_fail skip_py '飛ばす形'
record "TC-112 .py の台本を飛ばす形の木で失敗する" "$f"

# 5. 失敗を飲む。
make_tree swallow
sed 's/sh "\$c" ;;/sh "\$c" || true ;;/' "$root/scripts/check.sh" > "$tmp/swallow/scripts/check.sh"
cmp -s "$root/scripts/check.sh" "$tmp/swallow/scripts/check.sh" && echo "FAIL: swallow の置き換えが効かない" >&2
run_tree swallow
expect_fail swallow '失敗した台本があるのに'
record "TC-112 失敗した台本を飲む形の木で失敗する" "$f"

# 6. テストのない台本。
make_tree lonely
printf '#!/bin/sh\n: lonely\n' > "$tmp/lonely/scripts/checks/lonely.sh"
run_tree lonely
expect_fail lonely 'scripts/checks/lonely.sh'
record "TC-112 テストのない台本がある木で失敗し、台本を出す" "$f"

# 7. 再発防止が挙げた台本がない。
make_tree no_script
printf '## 失敗\n- **再発防止**\n  - scripts/checks/ghost.sh を動かす。\n' > "$tmp/no_script/.ai/retros.md"
run_tree no_script
expect_fail no_script 'retros.md:3'
record "TC-112 再発防止が挙げた台本がない木で失敗し、行を出す" "$f"

# 8. 再発防止が挙げたテストがない。
make_tree no_test
printf '## 失敗\n- **再発防止**\n  - test/sh/test_TC_902_ghost.sh を足す。\n' > "$tmp/no_test/.ai/retros.md"
run_tree no_test
expect_fail no_test 'test_TC_902_ghost.sh'
record "TC-112 再発防止が挙げたテストがない木で失敗する" "$f"

# 9. 再発防止の外にだけ、ない名前がある。
make_tree outside
printf '## 失敗\n- **問題**\n  - scripts/checks/ghost.sh\n- **再発防止**\n  - scripts/checks/example.sh\n- **次**\n  - test/sh/test_TC_902_ghost.sh\n' > "$tmp/outside/.ai/retros.md"
run_tree outside
expect_ok outside
record "TC-112 再発防止の外にだけない名前がある木で通る" "$f"

# 10. retros.md がない。
make_tree no_retros
rm "$tmp/no_retros/.ai/retros.md"
run_tree no_retros
expect_fail no_retros 'retros.md'
record "TC-112 .ai/retros.md がない木で失敗する（飛ばさない）" "$f"

# 11. check.sh がない。
make_tree no_check
rm "$tmp/no_check/scripts/check.sh"
run_tree no_check
expect_fail no_check 'scripts/check.sh'
record "TC-112 scripts/check.sh がない木で失敗する（飛ばさない）" "$f"

# 12. 今のレポジトリ。
rc=0
sh "$root/$chk" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'fix-script-runs: ok' "$tmp/repo.out" || f="${f:+$f / }fix-script-runs: ok が出ない"
record "TC-112 今のレポジトリで台本が通る" "$f"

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
