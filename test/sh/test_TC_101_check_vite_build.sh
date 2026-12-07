#!/bin/sh
# TC-101（YGO-170、G-110）: scripts/check.sh の vite build の段は、index.html か vite.config.ts があるのに
# package.json の scripts.build がないとき・node_modules/vite がないとき・組み立てが失敗するときに、飛ばさずに
# 0 以外で止まる。組み立てが通れば「通った」を出し、出力を木に残さない。どちらのファイルもないときは、その段で止まらない。
# 一時ディレクトリに組み合わせごとの木を作り、本物の check.sh を写して子のプロセスで動かす。
# PostgreSQL の道具は偽のもの（主版は本物の .ai/environment.md から読む）を PATH の頭に置くので、本物に依らない。
# 組み立てを動かす木は node_modules を本物の node_modules へのシンボリックリンクにする。ネットワークは使わない。
# 結果は test-results/sh/test_TC_101_check_vite_build.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_101_check_vite_build
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
stage='vite build の段'
msg_build='scripts.build がない'
msg_mods='node_modules/vite がない'
msg_fail='組み立てが失敗した'
msg_ok='check: vite build の段を通った'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

pg_major=$(sed -n 's/^| PostgreSQL | サーバーの主版 \([0-9][0-9]*\).*/\1/p' "$root/.ai/environment.md" | head -n 1)
node_major=$(node -p 'process.versions.node.split(".")[0]')

# 偽の PostgreSQL の道具（1 の段の主版の確かめを通すだけ）。
fake_bin="$tmp/bin"
mkdir -p "$fake_bin"
for t in initdb pg_ctl psql; do
    printf '#!/bin/sh\necho "%s (PostgreSQL) %s.0"\n' "$t" "$pg_major" > "$fake_bin/$t"
    chmod +x "$fake_bin/$t"
done

# 木を作る: $1 は木の名前。$2 が build なら scripts.build のある package.json、nobuild ならない package.json、
# none なら package.json を置かない。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    grep -E '^\| PostgreSQL \| ' "$root/.ai/environment.md" > "$tmp/$1/.ai/environment.md"
    case "$2" in
        build)
            printf '{"name":"example-tc-101","private":true,"type":"module","engines":{"node":"%s.x"},"scripts":{"build":"vite build"}}\n' "$node_major" > "$tmp/$1/package.json"
            printf '{"packages":{}}\n' > "$tmp/$1/package-lock.json" ;;
        nobuild)
            printf '{"name":"example-tc-101","private":true,"type":"module","engines":{"node":"%s.x"},"scripts":{"test":"vitest run"}}\n' "$node_major" > "$tmp/$1/package.json"
            printf '{"packages":{}}\n' > "$tmp/$1/package-lock.json" ;;
    esac
}

# 画面の入口と、$2 の中身の src/main.js を置く: $1 は木の名前。
put_entry() {
    printf '<!doctype html>\n<html lang="ja"><head><meta charset="utf-8" /><title>example</title></head>\n<body><div id="root"></div><script type="module" src="/src/main.js"></script></body></html>\n' > "$tmp/$1/index.html"
    mkdir -p "$tmp/$1/src"
    printf '%s\n' "$2" > "$tmp/$1/src/main.js"
}

# 木で check.sh を動かし、終了コードを rc に、出力を $tmp/<木>.out に置く。
run_tree() {
    rc=0
    PATH="$fake_bin:$PATH" CLIENT_DEV_API_TARGET='' sh "$tmp/$1/scripts/check.sh" > "$tmp/$1.out" 2>&1 || rc=$?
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

# 0 以外で終わり、$2 の文を出すこと: $1 は木の名前、$3 は testcase の名前。
expect_stop() {
    run_tree "$1"
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF "$stage: " "$tmp/$1.out" || f="${f:+$f / }段の名前が出ない"
    grep -qF "$2" "$tmp/$1.out" || f="${f:+$f / }「$2」が出ない"
    [ -z "$f" ] || cat "$tmp/$1.out" >&2
    record "$3" "$f"
}

# 1. index.html だけ（package.json も src/ もなし。src/ があると 0 の段で先に止まる）→ scripts.build がないで止まる。
make_tree html_only none
put_entry html_only 'export {};'
rm -rf "$tmp/html_only/src"
expect_stop html_only "$msg_build" "TC-101 index.html があり package.json がないと vite build の段で止まる"

# 2. vite.config.ts だけ → 同上。
make_tree config_only none
printf 'export default {};\n' > "$tmp/config_only/vite.config.ts"
expect_stop config_only "$msg_build" "TC-101 vite.config.ts があり package.json がないと vite build の段で止まる"

# 3. index.html と scripts.build のない package.json → 同上。
make_tree html_nobuild nobuild
put_entry html_nobuild 'export {};'
expect_stop html_nobuild "$msg_build" "TC-101 index.html があり scripts.build がないと vite build の段で止まる"

# 4. index.html と scripts.build、node_modules なし → node_modules/vite がないで止まる。
make_tree html_nomods build
put_entry html_nomods 'export {};'
expect_stop html_nomods "$msg_mods" "TC-101 index.html があり node_modules/vite がないと vite build の段で止まる"

# 5. vite.config.ts と scripts.build、node_modules なし → 同上。
make_tree config_nomods build
printf 'export default {};\n' > "$tmp/config_nomods/vite.config.ts"
expect_stop config_nomods "$msg_mods" "TC-101 vite.config.ts があり node_modules/vite がないと vite build の段で止まる"

# 6. 4 に node_modules のリンクと、構文の誤りのある src/main.js → 組み立てが失敗したで止まる。
make_tree broken build
put_entry broken 'const = ;'
ln -s "$root/node_modules" "$tmp/broken/node_modules"
expect_stop broken "$msg_fail" "TC-101 組み立てが失敗すると vite build の段で止まる"

# 7. 6 と同じで src/main.js が正しい → 通ったを出し、段の失敗の文を出さず、木に dist/ を残さない。
make_tree good build
put_entry good 'document.getElementById("root").textContent = "example";'
ln -s "$root/node_modules" "$tmp/good/node_modules"
run_tree good
f=""
grep -qxF "$msg_ok" "$tmp/good.out" || f="「通った」の行が出ない"
! grep -qF "$stage: " "$tmp/good.out" || f="${f:+$f / }段の失敗の文が出た"
[ ! -e "$tmp/good/dist" ] || f="${f:+$f / }木に dist/ が残った"
[ -z "$f" ] || cat "$tmp/good.out" >&2
record "TC-101 組み立てが通れば vite build の段を通り出力を木に残さない" "$f"

# 8. index.html も vite.config.ts もなく package.json だけ → その段で止まらない（その先の段で止まるのは構わない）。
make_tree neither build
run_tree neither
f=""
! grep -qF "$stage" "$tmp/neither.out" || f="どちらのファイルもないのに vite build の段が動いた"
record "TC-101 index.html も vite.config.ts もなければ vite build の段で止まらない" "$f"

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
