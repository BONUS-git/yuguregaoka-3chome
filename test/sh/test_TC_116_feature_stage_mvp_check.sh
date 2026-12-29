#!/bin/sh
# TC-116（NFR-103、REQ-080、YGO-199、G-127）: scripts/checks/feature-stage-mvp.sh は、段階のない機能・段階が 2 つある機能・
# roadmap.md §2 の MVP の行と食い違う木・mvp.md の MVP の機能の表と食い違う木・入力がない木で、0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じで、test-results/ もできない）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_116_feature_stage_mvp_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_116_feature_stage_mvp_check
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

# features.md: $1 木、$2 F-02 の段階、$3 F-03 の段階
write_feat() {
    printf '%s\n' \
        '## §1 方針' '' \
        '| 段階 | 位置づけ |' '|---|---|' '| 段階 9 | 例 |' '' \
        '## §2 機能一覧' '' \
        '| ID | 機能 | 要約 | FR | 主な NFR | 段階 | 体験 |' \
        '|----|------|------|----|----------|------|------|' \
        '| F-01 | 例 | 要約 | FR-001 | NFR-001 | MVP | 共通 |' \
        "| F-02 | 例 | 要約 | FR-002 | — | $2 | 共通 |" \
        "| F-03 | 例 | 要約 | FR-003 | — | $3 | 共通 |" \
        '' '## §7 逆引き' '' '| F-07 | FR-777 | 段階 9 |' > "$tmp/$1/.ai/features.md"
}

# roadmap.md: $1 木、$2 MVP の行の機能
write_road() {
    {
        printf '%s\n' \
            '## §2 段階の一覧' '' \
            '| 段階 | 機能 | 位置づけ |' \
            '|------|------|----------|'
        if [ -n "$2" ]; then printf '%s\n' "| MVP（段階 1） | $2 | 例 |"; fi
        printf '%s\n' \
            '| 段階 2 | F-02 の FR-060 を除く | 例 |' \
            '' '### 機能ごとの段階' '' \
            '| ID | 機能 | 段階 |' \
            '|----|------|------|' \
            '| F-09 | 例 | MVP |'
    } > "$tmp/$1/.ai/roadmap.md"
}

# mvp.md: $1 木、$2 (b) の表の最後の行の F の列（なくてよい）、$3 "no" なら F の列の表を置かない
write_mvp() {
    {
        printf '%s\n' '## (a) 中心の体験' ''
        if [ "${3:-}" = no ]; then
            printf '%s\n' '| 要素 | 要る理由 |' '|---|---|' '| 例 | F-01 |'
        else
            printf '%s\n' '| 要素 | F | 要る理由 |' '|---|---|---|' '| 例 | F-01・F-02 | 例 |'
        fi
        printf '%s\n' '' '## (b) M1 の機能' ''
        if [ "${3:-}" != no ]; then
            printf '%s\n' '| 機能 | F | FR |' '|---|---|---|' '| 例 | F-03 | FR-003 |'
            if [ -n "${2:-}" ]; then printf '%s\n' "| 例 | $2 | — |"; fi
        fi
        printf '%s\n' '' '## (c) 入れない機能' '' '入れない: F-02 は段階 2 まで先送り。F-77 も。'
    } > "$tmp/$1/.ai/mvp.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/feature-stage-mvp.sh" "$d/scripts/checks/feature-stage-mvp.sh"
    write_feat "$1" '段階 2（FR-060 は段階 3）' 'MVP'
    write_road "$1" 'F-01・F-02・F-03'
    write_mvp "$1"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/feature-stage-mvp.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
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
    grep -qF 'feature-stage-mvp: ok' "$tmp/$1.out" || f="${f:+$f / }feature-stage-mvp: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . | sort | while IFS= read -r p; do if [ -f "$p" ]; then cksum "$p"; else echo "$p"; fi; done)
}

# 1. そろった木（括弧の中の段階・「機能ごとの段階」の表の囮・(c) の文の囮は読まない）。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
[ ! -e "$tmp/good/test-results" ] || f="${f:+$f / }test-results/ ができた"
record "TC-116 そろった木で通り、何も書かない" "$f"

# 2. 段階が空の機能。
make_tree no_stage
write_feat no_stage '段階 2' ''
run_tree no_stage
expect_fail no_stage '段階のない機能' 'F-03'
record "TC-116 段階のない機能がある木で失敗し、機能を出す" "$f"

# 3. 段階が 2 つある機能。
make_tree two_stage
write_feat two_stage '段階 2' 'MVP・段階 2'
run_tree two_stage
expect_fail two_stage '段階が 2 つ以上' 'F-03'
record "TC-116 段階が 2 つある機能がある木で失敗し、機能を出す" "$f"

# 4. roadmap.md の MVP の行から F-03 を外す。
make_tree road_less
write_road road_less 'F-01・F-02'
run_tree road_less
expect_fail road_less 'F-03' 'roadmap.md'
record "TC-116 roadmap.md の MVP の行と食い違う木で失敗し、機能を出す" "$f"

# 5. mvp.md (b) に F-04 を足す。
make_tree mvp_more
write_mvp mvp_more 'F-04'
run_tree mvp_more
expect_fail mvp_more 'F-04' 'mvp.md'
record "TC-116 mvp.md の MVP の機能の表と食い違う木で失敗し、機能を出す" "$f"

# 6. roadmap.md §2 に MVP の行がない。
make_tree no_mvp_row
write_road no_mvp_row ''
run_tree no_mvp_row
expect_fail no_mvp_row 'MVP の行がない'
record "TC-116 roadmap.md §2 に MVP の行がない木で失敗する" "$f"

# 7. mvp.md に F の列の表がない。
make_tree no_f_table
write_mvp no_f_table '' no
run_tree no_f_table
expect_fail no_f_table 'F の表がない'
record "TC-116 mvp.md に F の列の表がない木で失敗する" "$f"

# 8. mvp.md がない。
make_tree no_mvp
rm "$tmp/no_mvp/.ai/mvp.md"
run_tree no_mvp
expect_fail no_mvp 'ファイルがない' 'mvp.md'
record "TC-116 mvp.md がない木で失敗する（飛ばさない）" "$f"

# 9. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/feature-stage-mvp.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'feature-stage-mvp: ok' "$tmp/repo.out" || f="${f:+$f / }feature-stage-mvp: ok が出ない"
record "TC-116 今のレポジトリで台本が通る" "$f"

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
