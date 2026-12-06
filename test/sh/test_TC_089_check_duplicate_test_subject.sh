#!/bin/sh
# TC-089（NFR-063、YGO-126、reviews/0009 の R-083）: scripts/check.sh は、test/ の test_TC_NNN_<題> の <題>
# （.test.ts・.test.tsx・.sh を除いた名前）が同じファイルが 2 つ以上あるときに、そのパスを出して止まる。
# 題が違えば、この段で止まらない。
# 一時ディレクトリに偽の番号（TC-9xx）の木を作り、本物の check.sh を写して子のプロセスで動かす。ネットワークは使わない。
# 木には TC-088 の段を通る表とチケット（どれも done）を置き、この段だけで止まるかを見る。
# 結果は test-results/sh/test_TC_089_check_duplicate_test_subject.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_089_check_duplicate_test_subject
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"
msg='同じ題のテストが 2 つ以上ある'
# この段を過ぎると、木に package.json がないので次の段の文で止まる。
next='package.json がないためテストを動かせない'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

# 組み合わせの木を作る: $1 は木の名前。TC-088 の段を通るよう、表とチケット（done）を置く。
make_tree() {
    mkdir -p "$tmp/$1/scripts" "$tmp/$1/.ai/tickets" "$tmp/$1/test"
    cp "$root/scripts/check.sh" "$tmp/$1/scripts/check.sh"
    cat > "$tmp/$1/.ai/roadmap.md" <<'EOF'
# 例の道筋

### M1 の土台のチケット

| チケット | 作るもの | 使う M1 の TC | 前に要るチケット |
|----------|----------|---------------|------------------|
| YGO-901 | 例の土台 | TC-901 | — |

### M1 の FR のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|
| YGO-902 | FR-901（例） | TC-902・TC-903 | YGO-901 |
EOF
    # 依存の節は表の列と同じにして、TC-091 の段（YGO-148）に掛からないようにする。
    printf '# YGO-901 例の土台\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: なし\n' > "$tmp/$1/.ai/tickets/YGO-901-example-base.md"
    printf '# YGO-902 例の FR\n状態: done\nM: M1\n\n## 依存\n- 前に要るチケット: YGO-901\n' > "$tmp/$1/.ai/tickets/YGO-902-example-fr.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/check.sh" > "$tmp/$1.out" 2>&1 || rc=$?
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

# a. 題が同じで TC の番号が違う 2 つ（古い番号の写しが残った形）→ 0 以外で、2 つのパスを出す。
make_tree renumbered
printf '// example\n' > "$tmp/renumbered/test/test_TC_902_example_adapter.test.ts"
printf '// example\n' > "$tmp/renumbered/test/test_TC_903_example_adapter.test.ts"
run_tree renumbered
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF -- "$msg" "$tmp/renumbered.out" || f="${f:+$f / }理由の文が出ない"
grep -qF -- 'test/test_TC_902_example_adapter.test.ts' "$tmp/renumbered.out" || f="${f:+$f / }1 つ目のパスが出ない"
grep -qF -- 'test/test_TC_903_example_adapter.test.ts' "$tmp/renumbered.out" || f="${f:+$f / }2 つ目のパスが出ない"
record "TC-089 題が同じで TC の番号が違うテストが 2 つあると check.sh が止まりパスを出す" "$f"

# b. .test.ts と .test.tsx で題が同じ → 0 以外。
make_tree ts_tsx
printf '// example\n' > "$tmp/ts_tsx/test/test_TC_902_example_panel.test.ts"
printf '// example\n' > "$tmp/ts_tsx/test/test_TC_903_example_panel.test.tsx"
run_tree ts_tsx
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF -- "$msg" "$tmp/ts_tsx.out" || f="${f:+$f / }理由の文が出ない"
record "TC-089 .test.ts と .test.tsx で題が同じテストがあると check.sh が止まる" "$f"

# c. 題が違う → この段では止まらず、次の段（package.json の段）まで進む。
make_tree distinct
printf '// example\n' > "$tmp/distinct/test/test_TC_902_example_adapter.test.ts"
printf '// example\n' > "$tmp/distinct/test/test_TC_903_example_panel.test.tsx"
run_tree distinct
f=""
if grep -qF -- "$msg" "$tmp/distinct.out"; then
    f="題が違うのに理由の文が出た"
fi
grep -qF -- "$next" "$tmp/distinct.out" || f="${f:+$f / }次の段まで進まない"
record "TC-089 題が違うテストだけならこの段で止まらない" "$f"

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
