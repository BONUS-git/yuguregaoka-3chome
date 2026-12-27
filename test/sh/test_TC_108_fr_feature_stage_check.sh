#!/bin/sh
# TC-108（NFR-111、REQ-046、YGO-190、G-126）: scripts/checks/fr-feature-stage.sh は、番号が重なる・機能のない FR・
# 段階のない機能・段階の一覧にない段階・節の見出しにない FR・requirements.md に行がない FR と NFR・入力のファイルがない木で、
# 0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_108_fr_feature_stage_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_108_fr_feature_stage_check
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

# requirements.md: $1 木、$2 §3 の節の見出しの括弧の中、$3 末尾に足す行（なくてよい）
write_req() {
    {
        printf '%s\n' '## 3. 機能要件' '' "### 3.1 例 ($2)" '' \
            '| ID | 要求 | 区分 |' '|---|---|---|' \
            '| FR-001 | 例 | [explicit] |' \
            '| FR-002 | 例 | [inferred] |' \
            '| FR-003 | 例 | [assumed] |' \
            '' '## 4. 非機能要件' '' \
            '| NFR-001 | 例 | [explicit] |'
        if [ -n "${3:-}" ]; then printf '%s\n' "$3"; fi
    } > "$tmp/$1/.ai/requirements.md"
}

# features.md: $1 木、$2 F-01 の FR の列、$3 F-02 の段階の列、$4 §6 の NFR の行
write_feat() {
    printf '%s\n' \
        '## §1 方針' '' \
        '## §2 機能一覧' '' \
        '| ID | 機能 | 要約 | FR | 主な NFR | 段階 | 体験 |' \
        '|----|------|------|----|----------|------|------|' \
        "| F-01 | 例 | 要約 | $2 | NFR-001 | MVP | 共通 |" \
        "| F-02 | 例 | 要約 | FR-003 | — | $3 | 共通 |" \
        ${5:+"$5"} \
        '' '## §6 全段階に効く非機能要件' '' '### 例' '' "$4" '' \
        '## §7 FR 逆引き' '' \
        '| F-07 | FR-777 | MVP |' > "$tmp/$1/.ai/features.md"
}

# 木を作る: 台本と、そろった 3 つのファイルを置く。
make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/fr-feature-stage.sh" "$d/scripts/checks/fr-feature-stage.sh"
    write_req "$1" 'FR-001〜FR-002、FR-003'
    write_feat "$1" 'FR-001, FR-002' '段階 2（例）' 'NFR-001'
    printf '%s\n' \
        '## §2 段階の一覧' '' \
        '| 段階 | 機能 | 位置づけ |' \
        '|------|------|----------|' \
        '| MVP（段階 1） | F-01 | 例 |' \
        '| 段階 2 | F-02 | 例 |' \
        '' '### 機能ごとの段階' '' \
        '| ID | 機能 | 段階 |' \
        '|----|------|------|' \
        '| F-09 | 例 | 段階 9 |' > "$d/.ai/roadmap.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/fr-feature-stage.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'fr-feature-stage: ok' "$tmp/$1.out" || f="${f:+$f / }fr-feature-stage: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。roadmap.md の「機能ごとの段階」の表と features.md §7 は読まない。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-108 そろった木で通り、何も書かない" "$f"

# 2. FR の番号が重なる。
make_tree dup_fr
write_req dup_fr 'FR-001〜FR-002、FR-003' '| FR-002 | 例 | [explicit] |'
run_tree dup_fr
expect_fail dup_fr '番号が重なる' 'FR-002'
record "TC-108 FR の番号が重なる木で失敗し、番号を出す" "$f"

# 3. NFR の番号が重なる。
make_tree dup_nfr
write_req dup_nfr 'FR-001〜FR-002、FR-003' '| NFR-001 | 例 | [explicit] |'
run_tree dup_nfr
expect_fail dup_nfr '番号が重なる' 'NFR-001'
record "TC-108 NFR の番号が重なる木で失敗し、番号を出す" "$f"

# 4. 機能のない FR。
make_tree no_feature
write_req no_feature 'FR-001〜FR-002、FR-003、FR-004' '| FR-004 | 例 | [explicit] |'
run_tree no_feature
expect_fail no_feature '機能のない FR' 'FR-004'
record "TC-108 機能のない FR がある木で失敗し、番号を出す" "$f"

# 5. 段階のない機能。
make_tree no_stage
write_feat no_stage 'FR-001, FR-002' '' 'NFR-001'
run_tree no_stage
expect_fail no_stage '段階のない機能' 'F-02'
record "TC-108 段階のない機能がある木で失敗し、機能を出す" "$f"

# 6. 段階の一覧にない段階（「機能ごとの段階」の表の段階 9 は一覧に数えない）。
make_tree bad_stage
write_feat bad_stage 'FR-001, FR-002' '段階 9' 'NFR-001'
run_tree bad_stage
expect_fail bad_stage '段階の一覧にない' 'F-02'
record "TC-108 段階が一覧にない木で失敗し、機能を出す" "$f"

# 7. 節の見出しにない FR。
make_tree no_heading
write_req no_heading 'FR-001〜FR-002'
run_tree no_heading
expect_fail no_heading '節の見出しにない' 'FR-003'
record "TC-108 節の見出しにない FR がある木で失敗し、番号を出す" "$f"

# 8. requirements.md に行がない FR。
make_tree no_row_fr
write_feat no_row_fr 'FR-001, FR-002, FR-009' '段階 2（例）' 'NFR-001'
run_tree no_row_fr
expect_fail no_row_fr '行がない FR' 'FR-009'
record "TC-108 requirements.md に行がない FR がある木で失敗し、番号を出す" "$f"

# 9. requirements.md に行がない NFR（features.md §6）。
make_tree no_row_nfr
write_feat no_row_nfr 'FR-001, FR-002' '段階 2（例）' 'NFR-001, NFR-009'
run_tree no_row_nfr
expect_fail no_row_nfr 'NFR-009'
record "TC-108 requirements.md に行がない NFR がある木で失敗し、番号を出す" "$f"

# 10. roadmap.md がない。
make_tree no_roadmap
rm "$tmp/no_roadmap/.ai/roadmap.md"
run_tree no_roadmap
expect_fail no_roadmap 'roadmap.md'
record "TC-108 roadmap.md がない木で失敗する（飛ばさない）" "$f"

# 11. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/fr-feature-stage.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'fr-feature-stage: ok' "$tmp/repo.out" || f="${f:+$f / }fr-feature-stage: ok が出ない"
record "TC-108 今のレポジトリで台本が通る" "$f"

# 12. features.md §2 の機能の番号が重なる。
make_tree dup_feat
write_feat dup_feat 'FR-001, FR-002' '段階 2（例）' 'NFR-001' '| F-02 | 例 | 要約 | FR-003 | — | 段階 2 | 共通 |'
run_tree dup_feat
expect_fail dup_feat '機能の番号が重なる' 'F-02'
record "TC-108 機能の番号が重なる木で失敗し、機能を出す" "$f"

# 13. 向きが逆の範囲の見出し。
make_tree rev_range
write_req rev_range 'FR-002〜FR-001、FR-003'
run_tree rev_range
expect_fail rev_range '範囲の向きが逆' 'FR-002〜FR-001'
record "TC-108 向きが逆の範囲の見出しで失敗し、範囲を出す" "$f"

# 14. 両端の種類が違う範囲の見出し。
make_tree mixed_range
write_req mixed_range 'FR-001〜NFR-002、FR-003'
run_tree mixed_range
expect_fail mixed_range '範囲の両端の種類が違う' 'FR-001〜NFR-002'
record "TC-108 両端の種類が違う範囲の見出しで失敗し、範囲を出す" "$f"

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
