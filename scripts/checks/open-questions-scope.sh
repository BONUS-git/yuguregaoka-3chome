#!/bin/sh
# TC-113（NFR-099、REQ-055、YGO-196、G-127）: 要回答の OQ の範囲と止める M の確かめ。何も書かない。別のプロセスで動かす。
# .ai/open-questions.md §2 の一覧で扱いが要回答の OQ ごとに、本文（`### OQ-NNN — ` から次の `### `・`## `・`---` まで）が次を満たす。
# (1) `- 当たる範囲: <値>` の行が 1 つ。値は 構想の意図・お金・法・倫理・公開の範囲 のどれか。
#     値は最初の「（」より前を前後の空白を除いて比べる（後ろに（理由）を書いてよい）[assumed]。行が 2 つあれば失敗 [assumed]。
# (2) `- 止める M: M<n>` の行が 1 つ。その M<n> が .ai/roadmap.md の `- M<n>: ` の行にある。
# 外れた OQ は番号を出して 0 以外で終わる。要回答がなければ通る。
# 意味は機械で読めないので、書いた範囲が 5 つのどれかであることだけを見る（意味は秘書の見直しが読む）。
# 入力のファイル（open-questions.md・roadmap.md）がなければ失敗にする（飛ばさない）[assumed]。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

oq=.ai/open-questions.md
rm=.ai/roadmap.md

for f in "$oq" "$rm"; do
    if [ ! -f "$f" ]; then
        echo "open-questions-scope: ファイルがない: $f" >&2
        exit 1
    fi
done

# roadmap の M の番号を集める（`- M<n>: ` の行）
ms=$(sed -n 's/^- \(M[0-9][0-9]*\): .*/\1/p' "$rm" | tr '\n' ' ')

awk -F'|' -v ms="$ms" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "open-questions-scope: " msg > "/dev/stderr"; nbad++ }
function val(line,   v, p) {
    v = line
    sub(/^- [^:]*:[ \t]*/, "", v)
    p = index(v, "（")
    if (p > 0) v = substr(v, 1, p - 1)
    return trim(v)
}
BEGIN {
    nbad = 0; sec = ""; cur = ""; col = 0; sawsec = 0
    n = split(ms, arr, " ")
    for (i = 1; i <= n; i++) hasm[arr[i]] = 1
}
/^## / { sec = ($0 ~ /^## §2/) ? "2" : "x"; if (sec == "2") sawsec = 1; cur = "" }
/^---/ { cur = "" }
/^### / {
    cur = ""
    if ($0 ~ /^### OQ-[0-9][0-9][0-9] — /) {
        id = substr($0, 5, 6)
        if (!(id in hseen)) { hseen[id] = 1; cur = id }
    }
    next
}
sec == "2" && $0 ~ /^\| *ID *\|/ {
    for (i = 1; i <= NF; i++) if (trim($i) == "扱い") col = i
    next
}
sec == "2" && col > 0 && $0 ~ /^\| *OQ-[0-9][0-9][0-9] *\|/ {
    if (trim($col) == "要回答") need[++nn] = trim($2)
    next
}
cur != "" {
    if ($0 ~ /^- 当たる範囲:/) { nscope[cur]++; scope[cur] = val($0) }
    else if ($0 ~ /^- 止める M:/) { nstop[cur]++; stop[cur] = val($0) }
}
END {
    if (!sawsec) bad("§2 の見出し（## §2）がない。要回答の OQ を数えられない")
    else if (col == 0) bad("§2 の一覧の見出し行に「扱い」の列がない。要回答の OQ を数えられない")
    for (i = 1; i <= nn; i++) {
        id = need[i]
        if (!(id in hseen)) { bad(id " 本文の見出し（### " id " — ）がない"); continue }
        if (nscope[id] != 1) bad(id " 「- 当たる範囲:」の行が 1 つでない（" nscope[id] + 0 " 個）")
        else if (scope[id] !~ /^(構想の意図|お金|法|倫理|公開の範囲)$/) bad(id " 当たる範囲が 5 つのどれでもない:「" scope[id] "」")
        if (nstop[id] != 1) bad(id " 「- 止める M:」の行が 1 つでない（" nstop[id] + 0 " 個）")
        else if (stop[id] !~ /^M[0-9]+$/) bad(id " 止める M が M<n> の形でない:「" stop[id] "」")
        else if (!(stop[id] in hasm)) bad(id " 止める M が roadmap.md の行にない: " stop[id])
    }
    if (nbad > 0) exit 1
    print "open-questions-scope: ok"
}' "$oq"
