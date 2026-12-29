#!/bin/sh
# TC-157（NFR-063、YGO-234、G-061）: scripts/checks/ticket-form.sh は、チケットの 1 行目の ID がファイル名と違う・
# 2〜7 行目の順が違う・行が足りない・形の外の名前がある・読むチケットが 0 件・.ai/tickets/ がない、gaps の表の行が 4 セル・
# 見出しがない・行が 0 件・表の外に G- の行がある・gaps.md がない、M1 の FR が api・db・async のどれにも出ない・
# 数字の境（FR-0101 だけ）・`- M1:` の行がない／FR がない／2 行ある・api・db・async のどれかがない木で、名前を出して 0 以外で終わる。
# そろった木（YGO-218 は崩れた形、gaps に \| を含む行がある）と今のレポジトリでは通る。何も書かない（木の cksum が前後で同じ）。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 結果は test-results/sh/test_TC_157_ticket_form_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_157_ticket_form_check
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

# 正しい形のチケット。$1 パス、$2 ID。
good_ticket() {
    printf '%s\n' "# YGO-$2 偽のチケット" '状態: open' 'M: M2' '種類: 実装' '担当: ジョブ' '親: なし' '依存: なし' '' '## 目的' '偽' > "$1"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai/tickets"
    cp "$root/scripts/checks/ticket-form.sh" "$d/scripts/checks/ticket-form.sh"
    printf '%s\n' '# 古い形' '状態: done' > "$d/.ai/tickets/YGO-218-old.md"
    good_ticket "$d/.ai/tickets/YGO-219-a.md" 219
    good_ticket "$d/.ai/tickets/YGO-220-b.md" 220
    printf '%s\n' '# gaps' '' '```' '| G-999 | 囲みの中 |' '```' '' \
        '| ID | 仕分け | 向かう M | 理由 | 出どころ |' '|----|----|----|----|----|' \
        '| G-001 | 暫定 | M2 | 理由 | R-1 |' \
        '| G-002 | 暫定 | M2 | 理由 `a \| b` | R-2 |' > "$d/.ai/gaps.md"
    printf '%s\n' '# roadmap' '' '- M1: 住所。FR-010, FR-020' '- M2: 手紙。FR-030' > "$d/.ai/roadmap.md"
    printf '%s\n' '# api' 'FR-010 の経路' > "$d/.ai/api.md"
    printf '%s\n' '# db' 'FR-020 の表' > "$d/.ai/db.md"
    printf '%s\n' '# async' 'FR-020' > "$d/.ai/async.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/ticket-form.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'ticket-form: ok' "$tmp/$1.out" || f="${f:+$f / }ticket-form: ok が出ない"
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
record "TC-157 そろった木で通り、何も書かない" "$f"

# 2. チケット。
make_tree id
printf '%s\n' '# YGO-299 偽' '状態: open' 'M: M2' '種類: 実装' '担当: ジョブ' '親: なし' '依存: なし' > "$tmp/id/.ai/tickets/YGO-221-c.md"
run_tree id
expect_fail id 'YGO-221-c.md' '1 行目'
record "TC-157 1 行目の ID がファイル名と違う木で失敗する" "$f"

make_tree order
printf '%s\n' '# YGO-221 偽' '状態: open' '種類: 実装' 'M: M2' '担当: ジョブ' '親: なし' '依存: なし' > "$tmp/order/.ai/tickets/YGO-221-c.md"
run_tree order
expect_fail order 'YGO-221-c.md' '3 行目'
record "TC-157 M: と 種類: の行が入れ替わっている木で失敗する" "$f"

make_tree nodep
printf '%s\n' '# YGO-221 偽' '状態: open' 'M: M2' '種類: 実装' '担当: ジョブ' '親: なし' > "$tmp/nodep/.ai/tickets/YGO-221-c.md"
run_tree nodep
expect_fail nodep 'YGO-221-c.md' '7 行に足りない'
record "TC-157 依存: の行がない木で失敗する" "$f"

make_tree empty
printf '%s\n' '# YGO-221 偽' '状態: open' 'M: ' '種類: 実装' '担当: ジョブ' '親: なし' '依存: なし' > "$tmp/empty/.ai/tickets/YGO-221-c.md"
run_tree empty
expect_fail empty 'YGO-221-c.md' '3 行目の値が空'
record "TC-157 値が空の行がある木で失敗する" "$f"

make_tree oddname
printf '%s\n' 'メモ' > "$tmp/oddname/.ai/tickets/notes.md"
run_tree oddname
expect_fail oddname 'notes.md'
record "TC-157 形の外の名前のファイルがある木で失敗する" "$f"

# 3. 飛ばさない組み合わせ。
make_tree none
rm "$tmp/none/.ai/tickets/YGO-219-a.md" "$tmp/none/.ai/tickets/YGO-220-b.md"
run_tree none
expect_fail none '0 件'
record "TC-157 YGO-219 以降のチケットが 0 件の木で失敗する（飛ばさない）" "$f"

make_tree nodir
rm -rf "$tmp/nodir/.ai/tickets"
run_tree nodir
expect_fail nodir '.ai/tickets'
record "TC-157 .ai/tickets/ がない木で失敗する（飛ばさない）" "$f"

# 4. gaps。
make_tree cell4
printf '%s\n' '| G-003 | 暫定 | M2 | 理由 |' >> "$tmp/cell4/.ai/gaps.md"
run_tree cell4
expect_fail cell4 'G-003' '5 つでない'
record "TC-157 gaps の行が 4 セルの木で失敗する" "$f"

make_tree pipe
printf '%s\n' '| G-003 | 暫定 | M2 | 理由 \| もう 1 つ | R-3 |' >> "$tmp/pipe/.ai/gaps.md"
run_tree pipe
expect_ok pipe
record "TC-157 gaps のセルの中の \\| を区切りにしない" "$f"

make_tree nohdr
printf '%s\n' '# gaps' '' '| G-001 | 暫定 | M2 | 理由 | R-1 |' > "$tmp/nohdr/.ai/gaps.md"
run_tree nohdr
expect_fail nohdr '見出しの行がない'
record "TC-157 gaps の表の見出しがない木で失敗する" "$f"

make_tree norows
printf '%s\n' '# gaps' '' '| ID | 仕分け | 向かう M | 理由 | 出どころ |' '|----|----|----|----|----|' > "$tmp/norows/.ai/gaps.md"
run_tree norows
expect_fail norows '行がない'
record "TC-157 gaps の表に行が 0 件の木で失敗する" "$f"

make_tree split
printf '%s\n' '' '| G-003 | 暫定 | M2 | 理由 | R-3 |' >> "$tmp/split/.ai/gaps.md"
run_tree split
expect_fail split 'G-003' '表の外'
record "TC-157 空行のあとに G- の行がある木で失敗する" "$f"

make_tree nogaps
rm "$tmp/nogaps/.ai/gaps.md"
run_tree nogaps
expect_fail nogaps 'gaps.md'
record "TC-157 gaps.md がない木で失敗する（飛ばさない）" "$f"

# 5. M1 の FR。
make_tree frnone
printf '%s\n' '# features' 'FR-010 FR-020' > "$tmp/frnone/.ai/features.md"
printf '%s\n' '# api' > "$tmp/frnone/.ai/api.md"
printf '%s\n' '# db' > "$tmp/frnone/.ai/db.md"
printf '%s\n' '# async' > "$tmp/frnone/.ai/async.md"
run_tree frnone
expect_fail frnone 'FR-010 が' 'FR-020 が'
record "TC-157 M1 の FR が api・db・async のどれにも出ない木で失敗する" "$f"

make_tree digit
printf '%s\n' '# api' 'FR-0101 だけ' > "$tmp/digit/.ai/api.md"
run_tree digit
expect_fail digit 'FR-010 が'
record "TC-157 FR-0101 だけがあり FR-010 が出ない木で失敗する（数字の境）" "$f"

make_tree nfr
printf '%s\n' '# api' 'NFR-010 だけ' > "$tmp/nfr/.ai/api.md"
printf '%s\n' '# db' 'NFR-010 だけ' > "$tmp/nfr/.ai/db.md"
printf '%s\n' '# async' 'NFR-010 だけ' > "$tmp/nfr/.ai/async.md"
run_tree nfr
expect_fail nfr 'FR-010 が'
record "TC-157 NFR-010 だけがあり FR-010 が出ない木で失敗する（左の境）" "$f"

make_tree nom1
printf '%s\n' '# roadmap' '- M2: 手紙。FR-030' > "$tmp/nom1/.ai/roadmap.md"
run_tree nom1
expect_fail nom1 'M1: '
record "TC-157 - M1: の行がない木で失敗する" "$f"

make_tree nofr
printf '%s\n' '# roadmap' '- M1: 住所' > "$tmp/nofr/.ai/roadmap.md"
run_tree nofr
expect_fail nofr 'FR がない'
record "TC-157 M1 の行に FR が 0 件の木で失敗する" "$f"

make_tree twom1
printf '%s\n' '- M1: もう 1 行。FR-010' >> "$tmp/twom1/.ai/roadmap.md"
run_tree twom1
expect_fail twom1 'M1: '
record "TC-157 - M1: の行が 2 つある木で失敗する" "$f"

for doc in api db async; do
    make_tree "no_$doc"
    rm "$tmp/no_$doc/.ai/$doc.md"
    run_tree "no_$doc"
    expect_fail "no_$doc" "$doc.md"
    record "TC-157 $doc.md がない木で失敗する（飛ばさない）" "$f"
done

# 番号 0 のチケット（古い形）は読まず、止まらずに通る。
make_tree zero
printf '%s\n' '# 古い形' > "$tmp/zero/.ai/tickets/YGO-000-zero.md"
run_tree zero
expect_ok zero
record "TC-157 番号が 0 のチケットは読まず、出力なしで止まらない" "$f"

# 6. 今のレポジトリ。書き換えないことも確かめる。
repo_snapshot() {
    (cd "$root" && find .ai scripts -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}
rbefore=$(repo_snapshot)
rc=0
sh "$root/scripts/checks/ticket-form.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
rafter=$(repo_snapshot)
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'ticket-form: ok' "$tmp/repo.out" || f="${f:+$f / }ticket-form: ok が出ない"
[ "$rbefore" = "$rafter" ] || f="${f:+$f / }今のレポジトリのファイルが書き換わった"
record "TC-157 今のレポジトリで台本が通る" "$f"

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
