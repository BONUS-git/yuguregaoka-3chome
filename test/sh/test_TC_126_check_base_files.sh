#!/bin/sh
# TC-126（NFR-063、YGO-197、G-083、retros.md 2026-11-26 の YGO-062 の 2 回目）: scripts/check.sh の土台のファイルの段は、
# テスト・コード・道具（package.json）があるのに、土台のファイル（scripts/prepare.sh・vitest.config.ts・src/app.ts・
# test/setup.ts・test/test_TC_033_no_oauth_webauthn_routes.test.ts）のどれかがない木で、そのファイル名を出して止まる。
# すべてそろえば、その文は出ない（package.json・package-lock.json の欠けは TC-125 の 1 の段が受け持つ）。
# 一時ディレクトリに偽の木（本物の check.sh・偽の PostgreSQL 18・roadmap・requirements・done のチケット）を作り、子のプロセスで動かす。
# どの木も 4 の段（使い捨ての PostgreSQL）より前で止まるので、PostgreSQL は起こさない。ネットワークは使わない。
# 結果は test-results/sh/test_TC_126_check_base_files.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_126_check_base_files
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg_base='がない: テスト・コード・道具があるときは土台のファイルがすべて要る'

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

# 偽の PostgreSQL の道具を置く: $1 はディレクトリ、$2 は道具の名前。
fake_tool() {
    mkdir -p "$1"
    printf '#!/bin/sh\necho "%s (PostgreSQL) 18.0"\n' "$2" > "$1/$2"
    chmod +x "$1/$2"
}

# 土台のファイルがすべてそろった木を作る: $1 は木の名前。
make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts" "$d/.ai/tickets" "$d/src" "$d/test" "$d/bin"
    cp "$root/scripts/check.sh" "$d/scripts/check.sh"
    printf '{"name":"example-tc-126","private":true,"engines":{"node":"%s.x"}}\n' "$node_major" > "$d/package.json"
    printf '{"packages":{}}\n' > "$d/package-lock.json"
    grep -E '^\| PostgreSQL \| ' "$root/.ai/environment.md" > "$d/.ai/environment.md"
    printf 'example\n' > "$d/.ai/brief.md"
    printf 'example\n' > "$d/LICENSE"
    cat > "$d/.ai/roadmap.md" <<'EOF'
# 例の道筋

## §4 MVP（段階 1）

- M1: 例。FR-901

### M1 の土台のチケット

| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |
|----------|----------|---------------|------------------|
| YGO-901 | 例の土台 | TC-033 | — |

### M1 の FR のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|

### 受け入れ条件
EOF
    printf '%s\n' '| ID | 中身 |' '|---|---|' '| FR-901 | 例 |' '| NFR-013 | 例 |' > "$d/.ai/requirements.md"
    printf '# YGO-901 例の土台\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' > "$d/.ai/tickets/YGO-901-example-base.md"
    # 土台のファイル。prepare.sh は、ロックファイルがないときに「package-lock.json がない」を出して止まる偽物。
    printf '%s\n' '#!/bin/sh' "echo 'package-lock.json がない（例）'" 'exit 1' > "$d/scripts/prepare.sh"
    printf '// example\n' > "$d/vitest.config.ts"
    printf '// example\n' > "$d/src/app.ts"
    printf '// example\n' > "$d/test/setup.ts"
    printf '// example\n' > "$d/test/test_TC_033_no_oauth_webauthn_routes.test.ts"
    fake_tool "$d/bin" initdb
    fake_tool "$d/bin" pg_ctl
    fake_tool "$d/bin" psql
}

run_tree() {
    rc=0
    PATH="$tmp/$1/bin:$PATH" sh "$tmp/$1/scripts/check.sh" > "$tmp/$1.out" 2>&1 || rc=$?
}

# 土台のファイルを 1 つ欠いた木で、そのファイル名を出して止まる。$1 は欠くファイル。
missing_case() {
    t=$(printf '%s' "$1" | tr '/.' '__')
    make_tree "$t"
    rm "$tmp/$t/$1"
    run_tree "$t"
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    grep -qF -- "$1 $msg_base" "$tmp/$t.out" || f="${f:+$f / }「${1} ${msg_base}」が出ない"
    [ -z "$f" ] || cat "$tmp/$t.out" >&2
    record "TC-126 $1 がないと check.sh が止まり、ファイル名を出す" "$f"
}

missing_case scripts/prepare.sh
missing_case vitest.config.ts
missing_case src/app.ts
missing_case test/setup.ts
missing_case test/test_TC_033_no_oauth_webauthn_routes.test.ts

# すべてそろえば、この段の文は出ない（先の段の node_modules/ がないで止まるのは構わない）。
make_tree all_present
run_tree all_present
f=""
if grep -qF -- "$msg_base" "$tmp/all_present.out"; then
    f="土台のファイルがそろっているのに、土台のファイルの文が出た"
fi
grep -qF 'node_modules/ がない' "$tmp/all_present.out" || f="${f:+$f / }土台のファイルの段の先まで進まない"
[ -z "$f" ] || cat "$tmp/all_present.out" >&2
record "TC-126 土台のファイルがすべてそろえばこの段の文は出ない" "$f"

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
