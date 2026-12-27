#!/bin/sh
# TC-124（NFR-098、REQ-053、YGO-211、G-137）: scripts/check.sh は scripts/checks/ の .sh・.py をすべて別のプロセスで動かし、
# 1 つでも 0 以外なら、そのファイル名を出して失敗する。.sh でも .py でもないファイルがあるとき・ファイルがあるのに
# 動かす行がない（消した・飛ばす形にした）ときも失敗する。空か、ないときは通る。
# 一時ディレクトリに最小の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# .py は PATH の頭に置いた偽の python3 で動かす（本物の Python には依らない）。
# 結果は test-results/sh/test_TC_124_checks_runner_line.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_124_checks_runner_line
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

# 偽の python3: 引数の台本を sh で動かす。
mkdir -p "$tmp/bin"
printf '#!/bin/sh\nexec sh "$@"\n' > "$tmp/bin/python3"
chmod +x "$tmp/bin/python3"

# 最小の木: check.sh が最後の「check: ok」まで進む。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    printf '例の構想\n' > "$tmp/$1/.ai/brief.md"
    printf '例の使用許諾\n' > "$tmp/$1/LICENSE"
    cat > "$tmp/$1/.ai/roadmap.md" <<'EOF'
# 例の道筋

- M1: 例の住所。FR-901
EOF
    cat > "$tmp/$1/.ai/requirements.md" <<'EOF'
# 例の要求

| ID | 内容 |
|----|------|
| FR-901 | 例の機能 |
| NFR-013 | 例の非機能 |
EOF
}

run_tree() {
    rc=0
    PATH="$tmp/bin:$PATH" sh "$tmp/$1/scripts/check.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'check: ok' "$tmp/$1.out" || f="${f:+$f / }check: ok が出ない"
}

expect_fail() {
    # $1: 木、$2: stderr に出るはずの文字列（空なら見ない）
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    if [ -n "$2" ]; then
        grep -qF -- "$2" "$tmp/$1.err" || f="${f:+$f / }「$2」が出ない"
    fi
    if grep -qF 'check: ok' "$tmp/$1.out"; then
        f="${f:+$f / }check: ok が出ている"
    fi
}

# 1. 0 を返す .sh と .py。exit 0 で終わる台本なので、source していないことも確かめる。
make_tree ok
mkdir -p "$tmp/ok/scripts/checks"
printf 'echo ran-sh > "$(dirname "$0")/../../ran-sh"\nexit 0\n' > "$tmp/ok/scripts/checks/a.sh"
printf 'echo ran-py > "$(dirname "$0")/../../ran-py"\nexit 0\n' > "$tmp/ok/scripts/checks/b.py"
run_tree ok
expect_ok ok
[ -e "$tmp/ok/ran-sh" ] && [ -e "$tmp/ok/ran-py" ] || f="${f:+$f / }台本が動いていない"
record "TC-124 0 を返す .sh と .py の木で通り、どちらも動く（source しない）" "$f"

# 2. .sh が 0 以外。
make_tree sh_fail
mkdir -p "$tmp/sh_fail/scripts/checks"
printf 'exit 0\n' > "$tmp/sh_fail/scripts/checks/a-good.sh"
printf 'exit 3\n' > "$tmp/sh_fail/scripts/checks/b-bad.sh"
run_tree sh_fail
expect_fail sh_fail 'b-bad.sh'
record "TC-124 .sh が 0 以外を返す木で失敗し、そのファイル名を出す" "$f"

# 3. .py が 0 以外。
make_tree py_fail
mkdir -p "$tmp/py_fail/scripts/checks"
printf 'exit 4\n' > "$tmp/py_fail/scripts/checks/c-bad.py"
run_tree py_fail
expect_fail py_fail 'c-bad.py'
record "TC-124 .py が 0 以外を返す木で失敗し、そのファイル名を出す" "$f"

# 4. .sh でも .py でもないファイル。
make_tree other
mkdir -p "$tmp/other/scripts/checks"
printf '例\n' > "$tmp/other/scripts/checks/notes.txt"
run_tree other
expect_fail other 'notes.txt'
record "TC-124 .sh でも .py でもないファイルがある木で失敗する（飛ばさない）" "$f"

# 5. 動かす行を消した check.sh。消えたのがちょうど 1 行かも確かめる。
make_tree no_line
mkdir -p "$tmp/no_line/scripts/checks"
printf 'exit 0\n' > "$tmp/no_line/scripts/checks/a.sh"
before=$(wc -l < "$tmp/no_line/scripts/check.sh")
grep -v '^checks_ran=0; for c in scripts/checks/' "$tmp/no_line/scripts/check.sh" > "$tmp/no_line/check.new"
mv "$tmp/no_line/check.new" "$tmp/no_line/scripts/check.sh"
after=$(wc -l < "$tmp/no_line/scripts/check.sh")
run_tree no_line
expect_fail no_line 'scripts/checks/'
[ "$((before - after))" -eq 1 ] || f="${f:+$f / }消えた行が 1 行でない（$((before - after)) 行）"
record "TC-124 ファイルがあるのに動かす行を消した木で失敗する" "$f"

# 6. 動かす行を continue で飛ばす形にした check.sh。
make_tree skip_line
mkdir -p "$tmp/skip_line/scripts/checks"
printf 'exit 0\n' > "$tmp/skip_line/scripts/checks/a.sh"
{
    grep -v '^checks_ran=0; for c in scripts/checks/' "$tmp/skip_line/scripts/check.sh" \
        | awk '/^checks_n=0; for c in scripts\/checks/ { print "checks_ran=0; for c in scripts/checks/*; do [ -e \"$c\" ] || continue; continue; done" } { print }'
} > "$tmp/skip_line/check.new"
mv "$tmp/skip_line/check.new" "$tmp/skip_line/scripts/check.sh"
grep -qF 'continue; continue; done' "$tmp/skip_line/scripts/check.sh" || cp /dev/null "$tmp/skip_line/.not-replaced"
run_tree skip_line
expect_fail skip_line 'scripts/checks/'
[ ! -e "$tmp/skip_line/.not-replaced" ] || f="${f:+$f / }飛ばす形に差し替えられていない"
record "TC-124 ファイルがあるのに動かす行を飛ばす形にした木で失敗する" "$f"

# 7. 空の scripts/checks/。
make_tree empty
mkdir -p "$tmp/empty/scripts/checks"
run_tree empty
expect_ok empty
record "TC-124 空の scripts/checks/ の木で通る" "$f"

# 8. scripts/checks/ がない。
make_tree none
run_tree none
expect_ok none
record "TC-124 scripts/checks/ がない木で通る" "$f"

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
