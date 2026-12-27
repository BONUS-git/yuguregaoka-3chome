#!/bin/sh
# TC-113（NFR-099、REQ-055、YGO-196、G-127）: scripts/checks/open-questions-scope.sh は、要回答の OQ が
# 当たる範囲の行を持たない・5 つ以外の範囲・止める M の行がない・roadmap にない M・範囲の行が 2 つ・本文の見出しがない・
# 入力のファイルがない木で、0 以外で終わる。
# 一時ディレクトリに偽の木（2 ファイル）を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_113_open_questions_scope_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_113_open_questions_scope_check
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
    Q_STATE="要回答"                 # OQ-001 の扱い
    Q_HEAD=1                         # OQ-001 の本文の見出しを書くか
    Q_SCOPE="- 当たる範囲: 法（理由）"  # 範囲の行（空なら書かない）
    Q_SCOPE2=""                      # 2 つ目の範囲の行
    Q_STOP="- 止める M: M1"          # 止める M の行（空なら書かない）
    Q_SEC="## §2 全項目一覧"         # §2 の見出し
    Q_COLNAME="扱い"                 # 一覧の状態の列の名前
}

write_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/open-questions-scope.sh" "$d/scripts/checks/open-questions-scope.sh"

    {
        printf '%s\n' '## §1 分類' '' "$Q_SEC" '' \
            "| ID | 分類 | $Q_COLNAME | FR/NFR | F- | 影響する文書 |" \
            '|----|------|------|--------|----|--------------|' \
            "| OQ-001 | 不足 | $Q_STATE | NFR-001 | — | gaps |" \
            '| OQ-002 | 不足 | 決定 | NFR-002 | — | gaps |' '' '---' '' '## §3 要回答' ''
        if [ "$Q_HEAD" = 1 ]; then
            printf '%s\n' '### OQ-001 — 例（不足 → 要回答）' ''
            if [ -n "$Q_SCOPE" ]; then printf '%s\n' "$Q_SCOPE"; fi
            if [ -n "$Q_SCOPE2" ]; then printf '%s\n' "$Q_SCOPE2"; fi
            if [ -n "$Q_STOP" ]; then printf '%s\n' "$Q_STOP"; fi
            printf '%s\n' '' '**質問**: 例' ''
        fi
        printf '%s\n' '---' '' '## §4 決定' '' '### OQ-002 — 例（不足 → 決定）' '' '**決定**: 例'
    } > "$d/.ai/open-questions.md"

    printf '%s\n' '## §4' '' '- M0: 基盤（FR なし）' '- M1: 住所。FR-001' > "$d/.ai/roadmap.md"
}

run_tree() {
    write_tree "$1"
    rc=0
    sh "$tmp/$1/scripts/checks/open-questions-scope.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'open-questions-scope: ok' "$tmp/$1.out" || f="${f:+$f / }open-questions-scope: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
reset_vars
write_tree good
before=$(snapshot good)
rc=0
sh "$tmp/good/scripts/checks/open-questions-scope.sh" > "$tmp/good.out" 2> "$tmp/good.err" || rc=$?
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-113 そろった木で通り、何も書かない" "$f"

# 2. 要回答のない木。
reset_vars
Q_STATE="決定"; Q_SCOPE=""; Q_STOP=""
run_tree none
expect_ok none
record "TC-113 要回答のない木で通る" "$f"

# 3. 当たる範囲の行がない。
reset_vars
Q_SCOPE=""
run_tree no_scope
expect_fail no_scope 'OQ-001' '当たる範囲'
record "TC-113 当たる範囲の行のない木で失敗し、OQ を出す" "$f"

# 4. 5 つ以外の範囲。
reset_vars
Q_SCOPE="- 当たる範囲: 技術"
run_tree bad_scope
expect_fail bad_scope 'OQ-001' '技術'
record "TC-113 5 つ以外の範囲の木で失敗し、OQ を出す" "$f"

# 5. 止める M の行がない。
reset_vars
Q_STOP=""
run_tree no_stop
expect_fail no_stop 'OQ-001' '止める M'
record "TC-113 止める M の行のない木で失敗し、OQ を出す" "$f"

# 6. roadmap にない M。
reset_vars
Q_STOP="- 止める M: M9"
run_tree bad_m
expect_fail bad_m 'OQ-001' 'M9'
record "TC-113 roadmap にない M の木で失敗し、OQ を出す" "$f"

# 7. 範囲の行が 2 つ。
reset_vars
Q_SCOPE2="- 当たる範囲: お金"
run_tree two_scope
expect_fail two_scope 'OQ-001' '当たる範囲'
record "TC-113 当たる範囲の行が 2 つある木で失敗する" "$f"

# 8. 要回答の OQ に本文の見出しがない。
reset_vars
Q_HEAD=0
run_tree no_head
expect_fail no_head 'OQ-001' '見出し'
record "TC-113 要回答の OQ に本文の見出しがない木で失敗する" "$f"

# 9. 入力のファイルがない（飛ばさない）。
reset_vars
write_tree no_oq
rm "$tmp/no_oq/.ai/open-questions.md"
rc=0
sh "$tmp/no_oq/scripts/checks/open-questions-scope.sh" > "$tmp/no_oq.out" 2> "$tmp/no_oq.err" || rc=$?
expect_fail no_oq 'open-questions.md'
g1="$f"
write_tree no_rm
rm "$tmp/no_rm/.ai/roadmap.md"
rc=0
sh "$tmp/no_rm/scripts/checks/open-questions-scope.sh" > "$tmp/no_rm.out" 2> "$tmp/no_rm.err" || rc=$?
expect_fail no_rm 'roadmap.md'
record "TC-113 open-questions.md か roadmap.md がない木で失敗する（飛ばさない）" "${g1:+$g1 / }$f"

# 9b. §2 の見出しがない・「扱い」の列がない（要回答があるのに数えられない木は通さない）。
reset_vars
Q_SEC="## §9 全項目一覧"
run_tree no_sec
expect_fail no_sec '## §2'
g1="$f"
reset_vars
Q_COLNAME="状態"
run_tree no_col
expect_fail no_col '「扱い」の列'
record "TC-113 §2 の見出しか「扱い」の列がない木で失敗する（飛ばさない）" "${g1:+$g1 / }$f"

# 10. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/open-questions-scope.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'open-questions-scope: ok' "$tmp/repo.out" || f="${f:+$f / }open-questions-scope: ok が出ない"
record "TC-113 今のレポジトリで台本が通る" "$f"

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
