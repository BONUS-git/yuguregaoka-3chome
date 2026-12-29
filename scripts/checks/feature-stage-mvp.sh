#!/bin/sh
# TC-116（NFR-103、REQ-080、YGO-199、G-127）: 機能の段階と MVP の機能の集まりの確かめ。何も書かない。別のプロセスで動かす。
# (1) .ai/features.md §2 の各機能（F-NN）に段階が 1 つだけある。段階は、段階の列の欄から「（」より後ろを除き、
#     `MVP`・`段階 N`・`このフェーズの範囲外` の数を数える [assumed]。0 個・2 個以上・MVP/段階 2/段階 3/範囲外
#     以外の 1 個・機能の番号の重なり・機能の行が 0 は失敗にする。
# (2) MVP の機能の集まりが同じ。
#     roadmap.md: ## §2 の中の、1 列目が「段階」の表のうち、1 列目（「（」より後ろを除く）が MVP の行の 2 列目の F-NN。
#                 MVP の行が 0 か 2 以上は失敗にする。「機能ごとの段階」の表（1 列目が ID）は読まない。
#     mvp.md: ## (b) から次の ## の手前まで。見出しの行に「F」だけのセルがある表の、その列の F-NN をすべて集める。
#             (a) は中心の体験の機能だけで MVP のすべてを持たないので、(b) を正とする [assumed]。集まりが空は失敗にする。
#     片方にだけある機能は、番号を出して失敗にする。
# 入力のファイルがなければ失敗にする（飛ばさない）。test-results/ に触れない。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

feat=.ai/features.md
road=.ai/roadmap.md
mvp=.ai/mvp.md

for f in "$feat" "$road" "$mvp"; do
    if [ ! -f "$f" ]; then
        echo "feature-stage-mvp: ファイルがない: $f" >&2
        exit 1
    fi
done

awk -F'|' -v feat="$feat" -v road="$road" -v mvp="$mvp" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "feature-stage-mvp: " msg > "/dev/stderr"; nbad++ }
# テキストの F-NN を arr に集める
function collectf(text, arr,    rest) {
    rest = text
    while (match(rest, /F-[0-9][0-9]/)) {
        arr[substr(rest, RSTART, RLENGTH)] = 1
        rest = substr(rest, RSTART + RLENGTH)
    }
}
BEGIN { nbad = 0; nfeat = 0; nroadmvp = 0 }
FILENAME == feat {
    if ($0 ~ /^## /) { insec2 = ($0 ~ /^## §2/); scol = 0 }
    if (!insec2) next
    if ($0 ~ /^\| *ID *\|/) {
        scol = 0
        for (i = 2; i <= NF; i++) if (trim($i) == "段階") scol = i
        next
    }
    if ($0 ~ /^\| *F-[0-9][0-9] *\|/ && scol > 0) {
        fid = trim($2)
        if (fid in seenf) { bad("機能の番号が重なる: " fid "（" feat ":" FNR "）"); next }
        seenf[fid] = 1; fl[++nfeat] = fid
        st = $scol; sub(/（.*/, "", st)
        n = 0; val = ""; rest = st
        while (match(rest, /MVP|段階 *[0-9]+|このフェーズの範囲外/)) {
            val = substr(rest, RSTART, RLENGTH)
            n++
            rest = substr(rest, RSTART + RLENGTH)
        }
        if (n == 0) bad("段階のない機能: " fid)
        else if (n >= 2) bad("段階が 2 つ以上ある機能: " fid)
        else {
            gsub(/ /, "", val)
            if (val != "MVP" && val != "段階2" && val != "段階3" && val != "このフェーズの範囲外")
                bad("決まりの段階でない: " fid " " trim(st))
        }
    }
    next
}
FILENAME == road {
    if ($0 ~ /^## /) { insec2r = ($0 ~ /^## §2/); intable = 0 }
    if (!insec2r) next
    if ($0 ~ /^\| *段階 *\|/) { intable = 1; next }
    if (!intable) next
    if ($0 !~ /^\|/) { intable = 0; next }
    if ($0 ~ /^\|[-| :]*$/) next
    s = $2; sub(/（.*/, "", s); s = trim(s)
    if (s == "MVP") { nroadmvp++; collectf($3, rmap) }
    next
}
FILENAME == mvp {
    if ($0 ~ /^## /) { inb = ($0 ~ /^## \(b\)/); fcol = 0 }
    if (!inb) next
    if ($0 !~ /^\|/) { fcol = 0; next }
    if ($0 ~ /^\|[-| :]*$/) next
    if (fcol == 0) {
        for (i = 2; i <= NF; i++) if (trim($i) == "F") fcol = i
        next
    }
    collectf($fcol, mmap)
    next
}
END {
    if (nfeat == 0) bad("機能の行がない: " feat " §2")
    if (nroadmvp == 0) bad("MVP の行がない: " road " §2")
    if (nroadmvp >= 2) bad("MVP の行が 2 つ以上ある: " road " §2")
    nm = 0; for (x in mmap) nm++
    if (nm == 0) bad("MVP の機能の表がない: " mvp " (b)")
    if (nroadmvp >= 1 && nm > 0) {
        for (x in rmap) if (!(x in mmap)) bad("roadmap.md §2 の MVP の行にあり、mvp.md (b) の表にない機能: " x)
        for (x in mmap) if (!(x in rmap)) bad("mvp.md (b) の表にあり、roadmap.md §2 の MVP の行にない機能: " x)
    }
    if (nbad > 0) exit 1
    print "feature-stage-mvp: ok"
}' "$feat" "$road" "$mvp"
