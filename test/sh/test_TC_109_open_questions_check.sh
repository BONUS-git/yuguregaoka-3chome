#!/bin/sh
# TC-109（NFR-112、REQ-047、YGO-191、G-126）: scripts/checks/open-questions.sh は、種類のない・種類が一覧の外・状態が 2 つある・
# 同じ OQ が 2 行ある・状態のない・根拠のない決定・§4 の外の決定・題が同じ OQ・入力のファイルがない・OQ の行がない木で、
# OQ の番号を出して 0 以外で終わる。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_109_open_questions_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_109_open_questions_check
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

# open-questions.md: $1 木、$2 OQ-001 の種類、$3 OQ-002 の状態、$4 §2 に足す行（なくてよい）、
# $5 OQ-002 の本文の行、$6 OQ-003 の見出しの題、$7 §2 の OQ-001 の行を消すなら x
write_oq() {
    {
        printf '%s\n' '## §1 分類と扱い' '' '## §2 全項目一覧' '' \
            '| ID | 分類 | 扱い | FR |' '|----|------|------|----|'
        if [ "${7:-}" != x ]; then printf '%s\n' "| OQ-001 | $2 | 決定 | FR-001 |"; fi
        printf '%s\n' \
            "| OQ-002 | 不足 | $3 | FR-002 |" \
            '| OQ-003 | リスク | 持ち越し | FR-003 |' \
            '| OQ-004 | 矛盾 | 要回答 | FR-004 |'
        if [ -n "${4:-}" ]; then printf '%s\n' "$4"; fi
        printf '%s\n' '' '## §3 要回答' '' \
            '### OQ-004 — 例の矛盾（矛盾）' '' '質問。' '' '---' '' \
            '## §4 決定' '' \
            '### OQ-001 — 例の決定 1（未確定 → 決定）' '' \
            '**ADR**: [0001-example](.ai/adr/0001-example.md)' '' '---' '' \
            '### OQ-002 — 例の決定 2（不足 → 決定）' '' \
            "$5" '' '---' '' \
            '## §5 持ち越し' '' \
            "### OQ-003 — $6（リスク）" '' '例。' ''
        if [ -n "${8:-}" ]; then printf '%s\n' "$8" ''; fi
        printf '%s\n' \
            '## §6 旧 ID との対応表' '' \
            '| Q-001 | OQ-001 | 例 |'
    } > "$tmp/$1/.ai/open-questions.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/open-questions.sh" "$d/scripts/checks/open-questions.sh"
    write_oq "$1" '未確定' '決定' '' '**決定**: 例の文。' '例の上限（10 件）'
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/open-questions.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'open-questions: ok' "$tmp/$1.out" || f="${f:+$f / }open-questions: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木（決定は ADR のリンクだけ・決定の文だけ、題の中に括弧がある）。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-109 そろった木で通り、何も書かない" "$f"

# 2. 種類が空。
make_tree no_kind
write_oq no_kind '' '決定' '' '**決定**: 例の文。' '例の上限（10 件）'
run_tree no_kind
expect_fail no_kind '種類' 'OQ-001'
record "TC-109 種類のない木で失敗し、OQ の番号を出す" "$f"

# 3. 種類が一覧の外。
make_tree bad_kind
write_oq bad_kind '質問' '決定' '' '**決定**: 例の文。' '例の上限（10 件）'
run_tree bad_kind
expect_fail bad_kind '種類' 'OQ-001'
record "TC-109 種類が一覧の外の木で失敗し、OQ の番号を出す" "$f"

# 4. 状態が 2 つ書かれている。
make_tree two_status
write_oq two_status '未確定' '決定・持ち越し' '' '**決定**: 例の文。' '例の上限（10 件）'
run_tree two_status
expect_fail two_status '状態' 'OQ-002'
record "TC-109 状態が 2 つある木で失敗し、OQ の番号を出す" "$f"

# 5. 同じ OQ が §2 に 2 行ある。
make_tree dup_row
write_oq dup_row '未確定' '決定' '| OQ-003 | リスク | 要回答 | FR-003 |' '**決定**: 例の文。' '例の上限（10 件）'
run_tree dup_row
expect_fail dup_row '2 つある' 'OQ-003'
record "TC-109 同じ OQ が 2 行ある木で失敗し、OQ の番号を出す" "$f"

# 6. 状態が空。
make_tree no_status
write_oq no_status '未確定' '' '' '**決定**: 例の文。' '例の上限（10 件）'
run_tree no_status
expect_fail no_status '状態' 'OQ-002'
record "TC-109 状態のない木で失敗し、OQ の番号を出す" "$f"

# 7. 決定の OQ に根拠がない。
make_tree no_evidence
write_oq no_evidence '未確定' '決定' '' '理由だけで決定の文がない。' '例の上限（10 件）'
run_tree no_evidence
expect_fail no_evidence '決定の文もない' 'OQ-002'
record "TC-109 根拠のない決定の木で失敗し、OQ の番号を出す" "$f"

# 8. 決定の OQ の本文が §5 にある（§4 の外）。
make_tree outside4
write_oq outside4 '未確定' '決定' '| OQ-005 | 不足 | 決定 | FR-005 |' '**決定**: 例の文。' '例の上限（10 件）' '' '### OQ-005 — 例の決定 5（不足 → 決定）

**決定**: 例の文。'
run_tree outside4
expect_fail outside4 '§4 の外' 'OQ-005'
record "TC-109 決定の本文が §4 の外にある木で失敗し、OQ の番号を出す" "$f"

# 9. 題が同じ 2 つの OQ（OQ-003 の題を OQ-002 と同じにする）。
make_tree same_title
write_oq same_title '未確定' '決定' '' '**決定**: 例の文。' '例の決定 2'
run_tree same_title
expect_fail same_title '題が同じ' 'OQ-002' 'OQ-003'
record "TC-109 題が同じ OQ の木で失敗し、両方の番号を出す" "$f"

# 10. open-questions.md がない。
make_tree no_file
rm "$tmp/no_file/.ai/open-questions.md"
run_tree no_file
expect_fail no_file 'open-questions.md'
record "TC-109 open-questions.md がない木で失敗する（飛ばさない）" "$f"

# 11. §2 に OQ の行がない。
make_tree no_rows
printf '%s\n' '## §2 全項目一覧' '' '| ID | 分類 | 扱い |' '|----|------|------|' '' '## §6 旧 ID との対応表' '| Q-001 | OQ-001 | 例 |' \
    > "$tmp/no_rows/.ai/open-questions.md"
run_tree no_rows
expect_fail no_rows 'OQ の行がない'
record "TC-109 §2 に OQ の行がない木で失敗する" "$f"

# 12. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/open-questions.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'open-questions: ok' "$tmp/repo.out" || f="${f:+$f / }open-questions: ok が出ない"
record "TC-109 今のレポジトリで台本が通る" "$f"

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
