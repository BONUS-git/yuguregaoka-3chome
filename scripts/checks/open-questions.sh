#!/bin/sh
# TC-109（NFR-112、REQ-047、YGO-191、G-126）: 未確定事項（.ai/open-questions.md）の整合の確かめ。何も書かない。別のプロセスで動かす。
# (1) §2 の一覧の各 OQ に、種類（不足・未確定・矛盾・リスク）と状態（要回答・決定・持ち越し）が 1 つずつある。
#     空・一覧の外・2 つ書いたもの・同じ OQ が 2 行あるもの・OQ の行が 0 は失敗にする。
# (2) 状態が決定の OQ は、§4 に `### OQ-NNN — …（… → 決定）` の見出しを持ち、その本文に ADR の番号（ADR-NNNN）・
#     adr/NNNN- のリンク・中身のある `**決定**:` の行のどれかがある。
# (3) 同じ論点の OQ が 2 つない。見分け方は本文の題が同じこと [assumed]。対象は §3〜§5 の `### OQ-NNN — ` の見出しすべて。
#     題は「— 」の後ろから最後の「（」の前まで（末尾の（種類 → 状態）を除く）。同じ番号の見出しが 2 つあるのも失敗にする。
# 一覧は `## §2` の `| OQ-NNN |` の行だけ読む（§6 の対応表は読まない）。入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

oq=.ai/open-questions.md

if [ ! -f "$oq" ]; then
    echo "open-questions: ファイルがない: $oq" >&2
    exit 1
fi

awk -F'|' -v oq="$oq" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "open-questions: " msg > "/dev/stderr"; nbad++ }
BEGIN { nbad = 0; nrow = 0; sec = ""; cur = "" }
/^## / {
    sec = ""
    if ($0 ~ /^## §2/) sec = "2"
    else if ($0 ~ /^## §3/) sec = "3"
    else if ($0 ~ /^## §4/) sec = "4"
    else if ($0 ~ /^## §5/) sec = "5"
    else if ($0 ~ /^## §6/) sec = "6"
    cur = ""
}
/^---/ { cur = "" }
/^### / {
    cur = ""
    if ($0 ~ /^### OQ-[0-9][0-9][0-9] — / && (sec == "3" || sec == "4" || sec == "5")) {
        id = substr($0, 5, 6)
        h = $0
        t = substr(h, index(h, " — ") + 5)
        # 末尾の「（種類 → 状態）」を除く: 最後の「（」から後ろ
        r = t; last = 0; off = 0
        while ((p = index(r, "（")) > 0) { off += p; last = off; r = substr(r, p + 3); off += 2 }
        if (last > 0) t = substr(t, 1, last - 1)
        t = trim(t)
        if (id in hsec) bad("見出しの OQ の番号が重なる: " id)
        else {
            hsec[id] = sec
            hdec[id] = (trim(h) ~ /→ 決定）$/)
            hline[id] = FNR
        }
        if (t in titleid) { bad("同じ論点の OQ が 2 つある（題が同じ）: " titleid[t] "・" id "「" t "」") }
        else titleid[t] = id
        cur = id
    }
    next
}
cur != "" {
    if ($0 ~ /ADR-[0-9][0-9][0-9][0-9]/ || $0 ~ /adr\/[0-9][0-9][0-9][0-9]-/ || $0 ~ /^\*\*決定\*\*(:|：) *[^ ]/) evid[cur] = 1
}
sec == "2" && $0 ~ /^\| *OQ-[0-9][0-9][0-9] *\|/ {
    id = trim($2); kind = trim($3); st = trim($4)
    if (id in rowseen) { bad("§2 に同じ OQ の行が 2 つある（状態が 2 つ）: " id); next }
    rowseen[id] = 1; nrow++
    if (kind !~ /^(不足|未確定|矛盾|リスク)$/) bad("種類が 1 つでない・一覧の外: " id "「" kind "」")
    if (st !~ /^(要回答|決定|持ち越し)$/) bad("状態が 1 つでない・一覧の外: " id "「" st "」")
    if (st == "決定") decided[++nd] = id
}
END {
    if (nrow == 0) bad("§2 に OQ の行がない: " oq)
    for (i = 1; i <= nd; i++) {
        id = decided[i]
        if (!(id in hsec)) bad("決定の OQ に §4 の見出しがない: " id)
        else if (hsec[id] != "4") bad("決定の OQ の本文が §4 の外にある: " id)
        else if (!hdec[id]) bad("決定の OQ の見出しの末尾が → 決定）でない: " id)
        else if (!(id in evid)) bad("決定の OQ に ADR の番号も決定の文もない: " id)
    }
    if (nbad > 0) exit 1
    print "open-questions: ok"
}' "$oq"
