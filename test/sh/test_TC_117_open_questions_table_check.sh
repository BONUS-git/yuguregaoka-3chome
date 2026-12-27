#!/bin/sh
# TC-117（NFR-104、REQ-081、YGO-200、G-128）: scripts/checks/open-questions-table.sh は、表にあって見出しがない・
# 見出しにあって表にない・表で番号が重なる・見出しで番号が重なる・見出しの形が違う・入力のファイルがない・
# §2 に OQ の行がない・§2 に表の見出しの行がない木で、OQ の番号を出して 0 以外で終わる。そろった木と §6 にだけ OQ の行がある木では通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_117_open_questions_table_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_117_open_questions_table_check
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

# open-questions.md: $1 木、$2 §2 の表に足す行（なくてよい）、$3 §5 の後ろに足す本文（なくてよい）、
# $4 OQ-003 の見出しの行、$5 §6 に足す行（なくてよい）
write_oq() {
    {
        printf '%s\n' '## §1 分類と扱い' '' '### 分類' '' '## §2 全項目一覧' '' \
            '| ID | 分類 | 扱い | FR |' '|----|------|------|----|' \
            '| OQ-001 | 未確定 | 決定 | FR-001 |' \
            '| OQ-002 | 不足 | 決定 | FR-002 |' \
            '| OQ-003 | リスク | 持ち越し | FR-003 |'
        if [ -n "${2:-}" ]; then printf '%s\n' "$2"; fi
        printf '%s\n' '' '## §3 要回答' '' '## §4 決定' '' \
            '### OQ-001 — 例の決定 1（未確定 → 決定）' '' '**決定**: 例。' '' \
            '### OQ-002 — 例の決定 2（不足 → 決定）' '' '**決定**: 例。' '' \
            '## §5 持ち越し' '' "${4:-### OQ-003 — 例の持ち越し（リスク）}" '' '例。' ''
        if [ -n "${3:-}" ]; then printf '%s\n' "$3" ''; fi
        printf '%s\n' '## §6 旧 ID との対応表' '' '| Q-001 | OQ-001 | 例 |'
        if [ -n "${5:-}" ]; then printf '%s\n' "$5"; fi
    } > "$tmp/$1/.ai/open-questions.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/open-questions-table.sh" "$d/scripts/checks/open-questions-table.sh"
    write_oq "$1"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/open-questions-table.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'open-questions-table: ok' "$tmp/$1.out" || f="${f:+$f / }open-questions-table: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-117 そろった木で通り、何も書かない" "$f"

# 2. 表にあって見出しがない。
make_tree no_head
write_oq no_head '| OQ-004 | 矛盾 | 要回答 | FR-004 |'
run_tree no_head
expect_fail no_head '表にあって本文の見出しがない' 'OQ-004'
record "TC-117 表にあって見出しがない木で失敗し、OQ の番号を出す" "$f"

# 3. 見出しにあって表にない。
make_tree no_row
write_oq no_row '' '### OQ-005 — 表にない見出し（不足）'
run_tree no_row
expect_fail no_row '表にない' 'OQ-005'
record "TC-117 見出しにあって表にない木で失敗し、OQ の番号を出す" "$f"

# 4. 表に同じ OQ が 2 行ある。
make_tree dup_row
write_oq dup_row '| OQ-002 | 不足 | 決定 | FR-002 |'
run_tree dup_row
expect_fail dup_row '重なる' 'OQ-002'
record "TC-117 表で番号が重なる木で失敗し、OQ の番号を出す" "$f"

# 5. 同じ OQ の見出しが 2 つある。
make_tree dup_head
write_oq dup_head '' '### OQ-003 — 例の持ち越し（リスク）'
run_tree dup_head
expect_fail dup_head '重なる' 'OQ-003'
record "TC-117 見出しで番号が重なる木で失敗し、OQ の番号を出す" "$f"

# 6. 見出しに ` — ` がない。
make_tree bad_form
write_oq bad_form '' '' '### OQ-003（例の持ち越し）'
run_tree bad_form
expect_fail bad_form '見出しの形' 'OQ-003'
record "TC-117 見出しの形が違う木で失敗し、OQ の番号を出す" "$f"

# 7. §6 にだけ OQ の行がある（§6 は読まない）。
make_tree sec6
write_oq sec6 '' '' '' '| Q-009 | OQ-009 | 例 |'
run_tree sec6
expect_ok sec6
record "TC-117 §6 だけにある OQ の行は数えず通る" "$f"

# 8. open-questions.md がない。
make_tree no_file
rm "$tmp/no_file/.ai/open-questions.md"
run_tree no_file
expect_fail no_file 'open-questions.md'
record "TC-117 open-questions.md がない木で失敗する（飛ばさない）" "$f"

# 9. §2 に OQ の行がない。
make_tree no_rows
printf '%s\n' '## §2 全項目一覧' '' '| ID | 分類 | 扱い | FR |' '|----|------|------|----|' '' '## §6 旧 ID との対応表' '| Q-001 | OQ-001 | 例 |' \
    > "$tmp/no_rows/.ai/open-questions.md"
run_tree no_rows
expect_fail no_rows 'OQ の行がない'
record "TC-117 §2 に OQ の行がない木で失敗する" "$f"

# 11. §2 に表の見出しの行がない（OQ の行と見出しは 1 対 1 でも失敗する）。
make_tree no_hdr
printf '%s\n' '## §2 全項目一覧' '' '| OQ-001 | 未確定 | 決定 | FR-001 |' '' '## §4 決定' '' '### OQ-001 — 例の決定' \
    > "$tmp/no_hdr/.ai/open-questions.md"
run_tree no_hdr
expect_fail no_hdr '表の見出しの行がない'
record "TC-117 §2 に表の見出しの行がない木で失敗する" "$f"

# 10. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/open-questions-table.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'open-questions-table: ok' "$tmp/repo.out" || f="${f:+$f / }open-questions-table: ok が出ない"
record "TC-117 今のレポジトリで台本が通る" "$f"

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
