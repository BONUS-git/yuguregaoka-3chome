#!/bin/sh
# TC-116（NFR-103、REQ-080、YGO-199、G-127）: scripts/checks/feature-stage-mvp.sh は、段階のない機能・段階が 2 つ以上ある機能・
# 決まりの段階でない機能・roadmap.md の MVP の行と食い違う木・mvp.md と食い違う木・MVP の行がない木・入力のファイルがない木で、
# 0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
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
        '## §2 機能一覧' '' \
        '| ID | 機能 | 要約 | FR | 主な NFR | 段階 | 体験 |' \
        '|----|------|------|----|----------|------|------|' \
        '| F-01 | 例 | 要約 | FR-001 | — | MVP | 共通 |' \
        "| F-02 | 例 | 要約 | FR-002 | — | $2 | 共通 |" \
        "| F-03 | 例 | 要約 | FR-003 | — | $3 | 共通 |" \
        '| F-04 | 例 | 要約 | FR-004 | — | このフェーズの範囲外 | 共通 |' \
        '' '## §7 FR 逆引き' '' \
        '| F-07 | FR-777 | MVP |' > "$tmp/$1/.ai/features.md"
}

# roadmap.md: $1 木、$2 MVP の行の機能、$3 あれば MVP の行（なければ別の名前の行）
write_road() {
    printf '%s\n' \
        '## §2 段階の一覧' '' \
        '| 段階 | 機能 | 位置づけ |' \
        '|------|------|----------|' \
        "| $3 | $2 | 例 |" \
        '| 段階 2 | F-03 | 例 |' \
        '' '### 機能ごとの段階' '' \
        '| ID | 機能 | 段階 |' \
        '|----|------|------|' \
        '| F-09 | 例 | MVP |' > "$tmp/$1/.ai/roadmap.md"
}

# mvp.md: $1 木、$2 M1 の表の F、$3 M2〜M6 の表の F
write_mvp() {
    printf '%s\n' \
        '## (a) 中心の体験' '' \
        '| 体験 | F |' '|---|---|' '| 例 | F-99 |' '' \
        '## (b) M1 の機能' '' \
        '| 機能 | F | FR | ADR |' '|---|---|---|---|' \
        "| 例 | $2 | FR-001 | ADR-0001 |" '' \
        '### FR-128〜FR-131 の受け入れ条件' '' \
        '| FR | ジョブが確かめるもの |' '|---|---|' '| FR-128 | F-98 |' '' \
        '### MVP の M2〜M6' '' \
        '| M | 機能 | F | FR | ADR |' '|---|---|---|---|---|' \
        "| M2 | 例 | $3 | FR-002 | ADR-0002 |" '' \
        '---' '' '## (c) 入れない機能' '' '| 機能 | F |' '|---|---|' '| 例 | F-97 |' \
        > "$tmp/$1/.ai/mvp.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/feature-stage-mvp.sh" "$d/scripts/checks/feature-stage-mvp.sh"
    write_feat "$1" 'MVP' '段階 2（FR-009 は段階 3）'
    write_road "$1" 'F-01・F-02' 'MVP（段階 1）'
    write_mvp "$1" 'F-01' 'F-02'
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/feature-stage-mvp.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'feature-stage-mvp: ok' "$tmp/$1.out" || f="${f:+$f / }feature-stage-mvp: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。(a) の表・「機能ごとの段階」の表・括弧の中の段階は数えない。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-116 そろった木で通り、何も書かない" "$f"

# 2. 段階のない機能。
make_tree no_stage
write_feat no_stage '' '段階 2'
run_tree no_stage
expect_fail no_stage '段階のない機能' 'F-02'
record "TC-116 段階のない機能がある木で失敗し、機能を出す" "$f"

# 3. 段階が 2 つある機能。
make_tree two_stage
write_feat two_stage 'MVP・段階 2' '段階 2'
run_tree two_stage
expect_fail two_stage '段階が 2 つ以上' 'F-02'
record "TC-116 段階が 2 つある機能がある木で失敗し、機能を出す" "$f"

# 4. 決まりの段階でない。
make_tree odd_stage
write_feat odd_stage 'MVP' '段階 9'
run_tree odd_stage
expect_fail odd_stage '決まりの段階でない' 'F-03'
record "TC-116 決まりの段階でない機能がある木で失敗し、機能を出す" "$f"

# 5. roadmap.md の MVP の行が mvp.md より少ない。
make_tree road_less
write_road road_less 'F-01' 'MVP（段階 1）'
run_tree road_less
expect_fail road_less 'F-02'
record "TC-116 roadmap.md の MVP の行と食い違う木で失敗し、機能を出す" "$f"

# 6. mvp.md の M2〜M6 の表に F-02 がない。
make_tree mvp_less
write_mvp mvp_less 'F-01' 'F-05'
run_tree mvp_less
expect_fail mvp_less 'F-02'
record "TC-116 mvp.md の表と食い違う木で失敗し、機能を出す" "$f"

# 7. roadmap.md §2 に MVP の行がない。
make_tree no_mvp_row
write_road no_mvp_row 'F-01・F-02' '段階 1'
run_tree no_mvp_row
expect_fail no_mvp_row 'MVP の行がない'
record "TC-116 roadmap.md に MVP の行がない木で失敗する" "$f"

# 8. mvp.md がない。
make_tree no_mvp
rm "$tmp/no_mvp/.ai/mvp.md"
run_tree no_mvp
expect_fail no_mvp 'mvp.md'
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
