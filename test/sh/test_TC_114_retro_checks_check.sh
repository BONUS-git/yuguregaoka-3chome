#!/bin/sh
# TC-114（NFR-100、REQ-075、YGO-197、G-127）: scripts/checks/retro-checks.sh は、気づけなかった理由に確かめの不足を書いた節が、
# 台本も段もテストも書かない・テストを書かない・挙げたテストのファイルがない・挙げた TC の行が test-plan にない・
# 挙げた台本がない・check.sh の動かす行がコメント・段の節に「の段」がないか挙げたテストが check.sh を名前に出さない・
# 入力のファイルがない・「気づけなかった理由」の行が 1 つもない木で、節の見出しを出して 0 以外で終わる。
# 一時ディレクトリに偽の木（本物の台本・1 行の check.sh・例の台本・例のテスト・test-plan・retros）を作り、子のプロセスで動かす。
# ネットワークは使わない。台本は何も書かない（木の cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_114_retro_checks_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_114_retro_checks_check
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
        msg=$(printf '%s' "$2" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g; s/"/\&quot;/g')
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"><failure message=\"$msg\"/></testcase>
"
        echo "FAIL: $1: $2" >&2
    fi
}

reset_vars() {
    R1='確かめの不足。例。'                  # 1 つ目の節の気づけなかった理由
    R2='確かめの不足。例。'                  # 2 つ目の節の気づけなかった理由
    S1='台本 `scripts/checks/example-check.sh` とテスト `test/sh/test_TC_901_example_check.sh` が確かめる。'
    S2='例の段を足した。`test/sh/test_TC_901_example_check.sh` が確かめる。'
    NO_REASON=0                             # 1 なら「気づけなかった理由」の行を書かない
    RUNNER_LINE='checks_ran=0; for c in scripts/checks/*; do [ -e "$c" ] || continue; sh "$c"; done'
    PLAN_ROW901='| TC-901 | 例（example-check.sh） |'
    HAVE_SCRIPT=1                           # 例の台本を置くか
    HAVE_TEST901=1                          # 例のテスト TC-901 を置くか
}

write_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai/tests" "$d/test/sh"
    cp "$root/scripts/checks/retro-checks.sh" "$d/scripts/checks/retro-checks.sh"
    printf '%s\n' '#!/bin/sh' "$RUNNER_LINE" > "$d/scripts/check.sh"
    if [ "$HAVE_SCRIPT" = 1 ]; then
        printf '%s\n' '#!/bin/sh' 'exit 0' > "$d/scripts/checks/example-check.sh"
    fi
    if [ "$HAVE_TEST901" = 1 ]; then
        printf '%s\n' '#!/bin/sh' '# 例: sh scripts/check.sh から動く' 'exit 0' > "$d/test/sh/test_TC_901_example_check.sh"
    fi
    printf '%s\n' '#!/bin/sh' '# 例' 'exit 0' > "$d/test/sh/test_TC_902_example_plain.sh"
    {
        printf '%s\n' '| ID | 中身 |' '|---|---|'
        if [ -n "$PLAN_ROW901" ]; then printf '%s\n' "$PLAN_ROW901"; fi
        printf '%s\n' '| TC-902 | 例 |'
    } > "$d/.ai/tests/test-plan.md"
    {
        printf '%s\n' '# 失敗の記録' '' '## 2026-01-01 — 台本の節' '' '- **問題**' '  - 例'
        if [ "$NO_REASON" != 1 ]; then printf '%s\n' '- **気づけなかった理由**' "  - $R1"; fi
        printf '%s\n' '- **再発防止**' "  - $S1" '' '## 2026-01-02 — 段の節' '' '- **問題**' '  - 例'
        if [ "$NO_REASON" != 1 ]; then printf '%s\n' '- **気づけなかった理由**' "  - $R2"; fi
        printf '%s\n' '- **再発防止**' "  - $S2" '' '## 2026-01-03 — 手順の誤りの節' '' '- **問題**' '  - 例'
        if [ "$NO_REASON" != 1 ]; then
            printf '%s\n' '- **気づけなかった理由**' \
                '  - 確かめの不足ではないので、段は足さない。確かめの不足ではなく手順の誤りである。'
        fi
        printf '%s\n' '- **再発防止**' '  - 例'
    } > "$d/.ai/retros.md"
}

run_tree() {
    write_tree "$1"
    rc=0
    sh "$tmp/$1/scripts/checks/retro-checks.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    t="$1"; shift
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$t.err" || f="${f:+$f / }「${s}」が出ない"
    done
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'retro-checks: ok' "$tmp/$1.out" || f="${f:+$f / }retro-checks: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木（台本の節と段の節）。何も書かない。
reset_vars
write_tree good
before=$(snapshot good)
rc=0
sh "$tmp/good/scripts/checks/retro-checks.sh" > "$tmp/good.out" 2> "$tmp/good.err" || rc=$?
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-114 そろった木で通り、何も書かない" "$f"

# 2. 確かめの不足の節がない木（「ではない」「ではなく」だけ）。
reset_vars
R1='確かめの不足ではない。'; R2='確かめの不足ではなく手順の誤りである。'; S1='例'; S2='例'
run_tree none
expect_ok none
record "TC-114 確かめの不足の節がない木（ではない・ではなく）で通る" "$f"

# 3. 台本もテストも段も書かない節。
reset_vars
S1='例'
run_tree no_checks
expect_fail no_checks '台本の節' 'テストを書いていない'
grep -qF '手順の誤りの節' "$tmp/no_checks.err" && f="${f:+$f / }確かめの不足でない節まで出した"
grep -qF '段の節' "$tmp/no_checks.err" && f="${f:+$f / }外れていない節まで出した"
record "TC-114 台本もテストも書かない節で失敗し、見出しを出す" "$f"

# 4. 台本は書くがテストを書かない節。
reset_vars
S1='台本 `scripts/checks/example-check.sh` を足した。'
run_tree no_test
expect_fail no_test '台本の節' 'テストを書いていない'
record "TC-114 テストを書かない節で失敗し、見出しを出す" "$f"

# 5. 挙げたテストのファイルがない。
reset_vars
HAVE_TEST901=0
run_tree no_test_file
expect_fail no_test_file 'テストのファイルがない' 'test/sh/test_TC_901_example_check.sh' '台本の節' '段の節'
record "TC-114 挙げたテストのファイルがない木で失敗し、見出しを出す" "$f"

# 6. 挙げた TC の行が test-plan にない。
reset_vars
PLAN_ROW901=''
run_tree no_plan_row
expect_fail no_plan_row 'TC-901 の行' '台本の節'
record "TC-114 挙げた TC の行が test-plan にない木で失敗し、見出しを出す" "$f"

# 7. 挙げた台本がない。
reset_vars
HAVE_SCRIPT=0
run_tree no_script
expect_fail no_script '台本のファイルがない' 'scripts/checks/example-check.sh' '台本の節'
record "TC-114 挙げた台本がない木で失敗し、見出しを出す" "$f"

# 7b. 挙げた台本の名前が test-plan にない。
reset_vars
PLAN_ROW901='| TC-901 | 例 |'
run_tree no_plan_script
expect_fail no_plan_script '台本の名前' '台本の節'
record "TC-114 挙げた台本の名前が test-plan にない木で失敗し、見出しを出す" "$f"

# 8. check.sh の動かす行がコメント。
reset_vars
RUNNER_LINE='# checks_ran=0; for c in scripts/checks/*; do [ -e "$c" ] || continue; sh "$c"; done'
run_tree runner_comment
expect_fail runner_comment 'scripts/checks/ をすべて動かす行' '台本の節'
record "TC-114 check.sh の動かす行がコメントの木で失敗し、見出しを出す" "$f"

# 9. 段の節に「の段」がない。
reset_vars
S2='例を足した。`test/sh/test_TC_901_example_check.sh` が確かめる。'
run_tree no_step_word
expect_fail no_step_word '段の節' '「の段」'
record "TC-114 段の節に「の段」がない木で失敗し、見出しを出す" "$f"

# 9b. 「の段階」は段として数えない。
reset_vars
S2='例の段階を足した。`test/sh/test_TC_901_example_check.sh` が確かめる。'
run_tree step_stage_word
expect_fail step_stage_word '段の節' '「の段」'
record "TC-114 「の段階」だけの節は段として数えず、失敗する" "$f"

# 10. 挙げたテストが check.sh を名前に出さない。
reset_vars
S2='例の段を足した。`test/sh/test_TC_902_example_plain.sh` が確かめる。'
run_tree test_no_check
expect_fail test_no_check '段の節' 'scripts/check.sh を名前に出していない'
record "TC-114 挙げたテストが check.sh を名前に出さない段の節で失敗し、見出しを出す" "$f"

# 11. 肯定と「ではない」が 1 行にある節に、確かめがない。
reset_vars
R2='確かめの不足ではない。ただし、この節には確かめの不足もある。'
S2='例'
run_tree mixed
expect_fail mixed '段の節'
record "TC-114 肯定と「ではない」が 1 行にある節に確かめがなければ失敗する" "$f"

# 12. 入力のファイルがない（飛ばさない）。
reset_vars
write_tree no_retros
rm "$tmp/no_retros/.ai/retros.md"
rc=0
sh "$tmp/no_retros/scripts/checks/retro-checks.sh" > "$tmp/no_retros.out" 2> "$tmp/no_retros.err" || rc=$?
expect_fail no_retros 'retros.md'
g1="$f"
write_tree no_plan
rm "$tmp/no_plan/.ai/tests/test-plan.md"
rc=0
sh "$tmp/no_plan/scripts/checks/retro-checks.sh" > "$tmp/no_plan.out" 2> "$tmp/no_plan.err" || rc=$?
expect_fail no_plan 'test-plan.md'
g2="$f"
write_tree no_chk
rm "$tmp/no_chk/scripts/check.sh"
rc=0
sh "$tmp/no_chk/scripts/checks/retro-checks.sh" > "$tmp/no_chk.out" 2> "$tmp/no_chk.err" || rc=$?
expect_fail no_chk 'scripts/check.sh'
record "TC-114 retros.md・test-plan.md・check.sh のどれかがない木で失敗する（飛ばさない）" "${g1:+$g1 / }${g2:+$g2 / }$f"

# 13. 「気づけなかった理由」の行が 1 つもない。
reset_vars
NO_REASON=1
run_tree no_reason
expect_fail no_reason '気づけなかった理由'
record "TC-114 「気づけなかった理由」の行が 1 つもない木で失敗する（飛ばさない）" "$f"

# 14. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/retro-checks.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'retro-checks: ok' "$tmp/repo.out" || f="${f:+$f / }retro-checks: ok が出ない"
record "TC-114 今のレポジトリで台本が通る" "$f"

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
