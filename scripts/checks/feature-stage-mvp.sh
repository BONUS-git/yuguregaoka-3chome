#!/bin/sh
# TC-116（NFR-103、REQ-080、YGO-199、G-127）: 機能の段階と MVP の機能の集まりの確かめ。
# 何も書かない。`test-results/` を読み書きしない。ネットワークを使わない。別のプロセスで動かす。
# 規則（読み方の細部は [assumed]）:
# (1) .ai/features.md §2 の表（見出し行の「段階」の列を名前で探す）の各 F-NN の行に、段階の語が 1 つだけある。
#     段階の語は `MVP`・`段階 N`・`このフェーズの範囲外`。セルの「（」より前だけを数える（括弧の中は数えない）。
#     0 個・2 個以上・語の外の余り・F-NN の番号が重なる・機能の行が 0 は失敗。
# (2) MVP の機能の集まりが同じ:
#     (2a) .ai/roadmap.md §2 の、1 列目の見出しが「段階」の最初の表の、1 列目が `MVP` の行の 3 列目の F-NN
#          （直後が ` の FR-` の F-NN は数えない。「機能ごとの段階」の表は読まない）。
#     (2b) .ai/mvp.md の `## (a)`・`## (b)` の節の、列の名前がちょうど `F` の表すべての F-NN の和集合
#          （`F-01・F-02` は 2 つに数え、`—` は無視する。(c)・(d) は読まない）。
#     (2a) と (2b) の片方にだけある F-NN は失敗。表や行がなく集まりが空なのも失敗。
# features.md の段階と roadmap.md §2 の一覧の一致は TC-122（roadmap-placement.sh）が確かめるので、ここでは比べない。
# コードの囲み（```）の中は読まない。入力がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

features=.ai/features.md
roadmap=.ai/roadmap.md
mvp=.ai/mvp.md

for f in "$features" "$roadmap" "$mvp"; do
    if [ ! -f "$f" ]; then
        echo "feature-stage-mvp: ファイルがない: $f" >&2
        exit 1
    fi
done

awk '
function bad(msg) { print "feature-stage-mvp: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/[ \t]/, "", s); return s }
function cut(s,   p) { p = index(s, "（"); if (p > 0) s = substr(s, 1, p - 1); return trim(s) }
function cells(line) { gsub(/\\\|/, "\001", line); return split(line, c, "|") }
function stagecount(s,   n) {
    n = 0
    gsub(/・|、|,|\//, "", s)
    while (s != "") {
        if (index(s, "MVP") == 1) s = substr(s, 4)
        else if (match(s, /^段階[0-9]+/)) s = substr(s, RLENGTH + 1)
        else if (index(s, "このフェーズの範囲外") == 1) s = substr(s, length("このフェーズの範囲外") + 1)
        else { rest = s; return -1 }
        n++
    }
    return n
}
BEGIN { nbad = 0; f = 0; nfeat = 0; nrow = 0; rtab = 0; nmvprow = 0; nmtab = 0 }
FNR == 1 { fence = 0; f++; sec = 0; col = 0; inab = 0; mcol = 0 }
/^```/ { fence = !fence; next }
fence { next }

# --- features.md ---
f == 1 && /^## / { sec = (index($0, "## §2 ") == 1) ? 2 : 0; col = 0; next }
f == 1 && sec == 2 && /^\|/ {
    n = cells($0)
    if (col == 0) {
        for (i = 2; i < n; i++) if (trim(c[i]) == "段階") col = i
        if (col != 0) next
    }
    if (trim(c[2]) ~ /^F-[0-9]+$/) {
        id = trim(c[2])
        nfeat++
        if (id in seenf) bad(id ": features.md §2 に 2 回ある（機能の番号が重なる）")
        seenf[id] = 1
        if (col == 0) { bad(id ": features.md §2 の表に「段階」の列がない"); next }
        k = stagecount(cut(c[col]))
        if (k < 0) bad(id ": 段階の語でない文字がある（" c[col] "）")
        else if (k == 0) bad("段階のない機能: " id)
        else if (k >= 2) bad("段階が 2 つ以上ある機能: " id "（" k " 個）")
    }
    next
}

# --- roadmap.md ---
f == 2 && /^## / { sec = (index($0, "## §2 ") == 1) ? 2 : 0; next }
f == 2 && sec == 2 {
    if ($0 !~ /^\|/) { if (rtab == 1) rtab = 2; next }
    n = cells($0)
    if (rtab == 0) { if (trim(c[2]) == "段階") rtab = 1; next }
    if (rtab != 1) next
    if (cut(c[2]) == "MVP") {
        nmvprow++
        rest = c[3]
        while (match(rest, /F-[0-9]+/)) {
            id = substr(rest, RSTART, RLENGTH)
            rest = substr(rest, RSTART + RLENGTH)
            if (index(rest, " の FR-") == 1) continue
            rset[id] = 1
        }
    }
    next
}

# --- mvp.md ---
f == 3 && /^## / { inab = ($0 ~ /^## \((a|b)\)/); mcol = 0; next }
f == 3 && inab {
    if ($0 !~ /^\|/) { mcol = 0; next }
    n = cells($0)
    if (mcol == 0) {
        for (i = 2; i < n; i++) if (trim(c[i]) == "F") { mcol = i; nmtab++; break }
        next
    }
    rest = c[mcol]
    while (match(rest, /F-[0-9]+/)) {
        id = substr(rest, RSTART, RLENGTH)
        rest = substr(rest, RSTART + RLENGTH)
        mset[id] = 1
    }
}

END {
    if (nfeat == 0) bad("features.md §2 に機能の行がない")
    if (nmvprow == 0) bad("roadmap.md §2 の「段階」の表に MVP の行がない")
    nr = 0; for (id in rset) nr++
    if (nmvprow > 0 && nr == 0) bad("roadmap.md §2 の MVP の行に F-NN がない")
    if (nmtab == 0) bad("mvp.md (a)・(b) に列の名前が F の表がない")
    nm = 0; for (id in mset) nm++
    if (nmtab > 0 && nm == 0) bad("mvp.md (a)・(b) の F の列に F-NN がない")
    for (id in rset)
        if (!(id in mset)) bad(id ": roadmap.md §2 の MVP の行にあり mvp.md (a)・(b) の MVP の機能の表にない")
    for (id in mset)
        if (!(id in rset)) bad(id ": mvp.md (a)・(b) の MVP の機能の表にあり roadmap.md §2 の MVP の行にない")
    if (nbad > 0) exit 1
}' "$features" "$roadmap" "$mvp" || exit 1

echo "feature-stage-mvp: ok"
