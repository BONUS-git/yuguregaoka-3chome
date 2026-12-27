#!/bin/sh
# TC-125（NFR-063、YGO-197、retros.md 2026-11-26 の 380a19）: scripts/check.sh の 1 の段（Node.js とロックファイル）は、
# package.json の engines.node の主版が node の主版と違うとき・engines.node に主版がないとき・PATH に node がないとき・
# package-lock.json がないときに、要る主版か理由を出して止まる。主版が合いロックファイルがあれば、この段の文は出ない。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす（形は TC-067 と同じ）。
# どの木も 4 の段（使い捨ての PostgreSQL）より前で止まるので、PostgreSQL は起こさない。ネットワークは使わない。
# 結果は test-results/sh/test_TC_125_check_node_stage.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_125_check_node_stage
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg_major='node の主版が'
msg_engines='engines.node に主版'
msg_nonode='node がない'
msg_lock='package-lock.json がない: 依存を変える変更'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

record() {
    # $1: testcase の名前、$2: 失敗の文（空なら通った）
    total=$((total + 1))
    if [ -z "$2" ]; then
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"/>
"
    else
        failures=$((failures + 1))
        msg=$(printf '%s' "$2" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g; s/"/\&quot;/g')
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"><failure message=\"$msg\"/></testcase>
"
        echo "FAIL: $1: $2" >&2
    fi
}

node_major=$(node -p 'process.versions.node.split(".")[0]')

# 木を作る: $1 は木の名前、$2 は package.json の engines の行（空なら engines を書かない）。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    if [ -n "$2" ]; then
        printf '{"name":"example-tc-125","private":true,"engines":{"node":"%s"}}\n' "$2" > "$tmp/$1/package.json"
    else
        printf '{"name":"example-tc-125","private":true}\n' > "$tmp/$1/package.json"
    fi
    grep -E '^\| PostgreSQL \| ' "$root/.ai/environment.md" > "$tmp/$1/.ai/environment.md"
}

# 偽の PostgreSQL の道具を置く: $1 はディレクトリ、$2 は道具の名前。
fake_tool() {
    mkdir -p "$1"
    printf '#!/bin/sh\necho "%s (PostgreSQL) 18.0"\n' "$2" > "$1/$2"
    chmod +x "$1/$2"
}

# 止まることを確かめる: $1 は木の名前、$2 は出るはずの文。
expect_stop() {
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$2" "$tmp/$1.out" || f="${f:+$f / }「${2}」が出ない"
    [ -z "$f" ] || cat "$tmp/$1.out" >&2
}

# 1. engines.node が 1.x（node の主版と違う）→ 0 以外で、主版の違いを出す。
make_tree wrong_major '1.x'
printf '{"packages":{}}\n' > "$tmp/wrong_major/package-lock.json"
rc=0
sh "$tmp/wrong_major/scripts/check.sh" > "$tmp/wrong_major.out" 2>&1 || rc=$?
expect_stop wrong_major "$msg_major"
grep -qF '検証の環境に Node.js 1 を入れる' "$tmp/wrong_major.out" || f="${f:+$f / }要る主版を出さない"
record "TC-125 engines.node の主版が node と違うと check.sh が止まり、要る主版を出す" "$f"

# 2. engines.node に主版がない → 0 以外で、理由を出す。
make_tree no_engines ''
printf '{"packages":{}}\n' > "$tmp/no_engines/package-lock.json"
rc=0
sh "$tmp/no_engines/scripts/check.sh" > "$tmp/no_engines.out" 2>&1 || rc=$?
expect_stop no_engines "$msg_engines"
record "TC-125 engines.node に主版がないと check.sh が止まる" "$f"

# 3. PATH に node がない → 0 以外で、要る主版と node がないことを出す。
#    PATH には check.sh がその段までに使う道具だけを置く（TC-067 の initdb がない木と同じ）。
make_tree no_node "$node_major.x"
printf '{"packages":{}}\n' > "$tmp/no_node/package-lock.json"
nb="$tmp/no_node/bin"
mkdir -p "$nb"
for c in dirname find head sed grep; do
    ln -s "$(command -v "$c")" "$nb/$c"
done
rc=0
PATH="$nb" /bin/sh "$tmp/no_node/scripts/check.sh" > "$tmp/no_node.out" 2>&1 || rc=$?
expect_stop no_node "$msg_nonode"
grep -qF "検証の環境に Node.js $node_major を入れる" "$tmp/no_node.out" || f="${f:+$f / }要る主版を出さない"
record "TC-125 PATH に node がないと check.sh が止まり、要る主版を出す" "$f"

# 4. 主版は合うがロックファイルがない → 0 以外で、理由を出す。
make_tree no_lock "$node_major.x"
rc=0
sh "$tmp/no_lock/scripts/check.sh" > "$tmp/no_lock.out" 2>&1 || rc=$?
expect_stop no_lock "$msg_lock"
record "TC-125 ロックファイルがないと check.sh が止まる" "$f"

# 5. 主版が合いロックファイルがある → この段の文はどれも出ない（その先の段で止まるのは構わない）。
make_tree ok_stage "$node_major.x"
printf '{"packages":{}}\n' > "$tmp/ok_stage/package-lock.json"
fake_tool "$tmp/ok_stage/bin" initdb
fake_tool "$tmp/ok_stage/bin" pg_ctl
fake_tool "$tmp/ok_stage/bin" psql
rc=0
PATH="$tmp/ok_stage/bin:$PATH" sh "$tmp/ok_stage/scripts/check.sh" > "$tmp/ok_stage.out" 2>&1 || rc=$?
f=""
for s in "$msg_major" "$msg_engines" "$msg_nonode" "$msg_lock"; do
    if grep -qF -- "$s" "$tmp/ok_stage.out"; then
        f="${f:+$f / }主版が合いロックファイルがあるのに「${s}」が出た"
    fi
done
[ -z "$f" ] || cat "$tmp/ok_stage.out" >&2
record "TC-125 主版が合いロックファイルがあれば 1 の段の文は出ない" "$f"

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
