#!/bin/sh
# TC-117（NFR-104、REQ-081、YGO-200、G-128）: 未確定事項の一覧の表と本文の見出しの 1 対 1 の確かめ。何も書かない。別のプロセスで動かす。
# 規則:
# (1) .ai/open-questions.md の §2 に見出しの行 `| ID | 分類 | 扱い | … |`（列が 4 つ以上）があり、その表の
#     `| OQ-NNN |` の行を集める。行が 0・同じ番号が 2 回は失敗にする。見出しの行がなければ失敗にする [assumed]。
# (2) §2 の外の `### OQ-NNN` の見出しをすべて集める。番号の後ろが ` — ` でない見出しは失敗にする [assumed]。
#     同じ番号が 2 回あるのも失敗にする。コードの囲み（```）の中は読まない [assumed]。
# (3) 表にあって見出しがない・見出しにあって表にない OQ は、番号を出して失敗にする。
# §6 の対応表（`| Q-001 | OQ-001 |`）と §2 の外の表の行は数えない。入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

oq=.ai/open-questions.md

if [ ! -f "$oq" ]; then
    echo "open-questions-table: ファイルがない: $oq" >&2
    exit 1
fi

awk -F'|' -v oq="$oq" '
function bad(msg) { print "open-questions-table: " msg > "/dev/stderr"; nbad++ }
BEGIN { nbad = 0; nrow = 0; sec = ""; hashdr = 0 }
/^```/ { fence = !fence; next }
fence { next }
/^## / {
    sec = ""
    if ($0 ~ /^## §2([^0-9]|$)/) sec = "2"
    next
}
sec == "2" && $0 ~ /^\| *ID *\| *分類 *\| *扱い *\|/ {
    if (NF - 2 >= 4) hashdr = 1
    next
}
sec == "2" && $0 ~ /^\| *OQ-[0-9][0-9][0-9] *\|/ {
    id = $2; gsub(/[ \t\r]/, "", id)
    if (id in row) bad("表で番号が重なる: " id)
    else { row[id] = 1; ord[++nrow] = id }
    next
}
sec != "2" && /^### OQ-[0-9][0-9][0-9]/ {
    id = substr($0, 5, 6)
    if ($0 !~ /^### OQ-[0-9][0-9][0-9] — /) bad("見出しの形が ### OQ-NNN — <題> でない: " id)
    if (id in head) bad("見出しで番号が重なる: " id)
    else { head[id] = 1; hord[++nh] = id }
}
END {
    if (!hashdr) bad("§2 に ID・分類・扱いで始まり全部で 4 列以上の表の見出しの行がない:" oq)
    if (nrow == 0) bad("§2 の表に OQ の行がない: " oq)
    for (i = 1; i <= nrow; i++) if (!(ord[i] in head)) bad("表にあって本文の見出しがない: " ord[i])
    for (i = 1; i <= nh; i++) if (!(hord[i] in row)) bad("本文の見出しにあって表にない: " hord[i])
    if (nbad > 0) exit 1
    print "open-questions-table: ok"
}' "$oq"
