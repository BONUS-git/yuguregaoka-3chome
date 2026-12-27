#!/bin/sh
# TC-107（NFR-110、REQ-045、YGO-189、G-126）: 構想の見出しと要求仕様の対応の確かめ。何も書かない。別のプロセスで動かす。
# (1) .ai/brief.md の見出し（# の行。コードの囲みの中は除く）が、.ai/brief-map.md の表（`| ブリーフの見出し |` で
#     始まる）の 1 列目にある。
# (2) 表の 4 列目が空でなく、番号か「範囲の外」がある。番号（FR-NNN・NFR-NNN。範囲は中の番号も）は
#     .ai/requirements.md に行がある。番号も「範囲の外」もない行は失敗にする [assumed]。
# (3) .ai/requirements.md の FR・NFR の行（表の ID の列）の区分（4 列目）に [explicit]・[inferred]・[assumed] がある。
# (4) 1 行に 2 つの行がつながっている（`|| FR-NNN |`）ものは失敗にする [assumed]。
# 入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

req=.ai/requirements.md
brief=.ai/brief.md
map=.ai/brief-map.md

for f in "$req" "$brief" "$map"; do
    if [ ! -f "$f" ]; then
        echo "brief-map: ファイルがない: $f" >&2
        exit 1
    fi
done

awk -F'|' -v req="$req" -v brief="$brief" -v map="$map" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "brief-map: " msg > "/dev/stderr"; nbad++ }
BEGIN { nbad = 0; fence = 0; intable = 0; seen_table = 0; nh = 0 }
FILENAME == req {
    if ($0 ~ /^\| *N?FR-[0-9][0-9][0-9] *\|/) {
        id = trim($2)
        ids[id] = 1
        if ($4 !~ /\[explicit\]|\[inferred\]|\[assumed\]/) bad("印のない行: " req ":" FNR " " id)
        if (match($0, /\|\| *N?FR-[0-9][0-9][0-9] *\|/)) {
            s = substr($0, RSTART, RLENGTH); gsub(/[| ]/, "", s)
            ids[s] = 1
            bad("1 行に 2 つの行がある: " req ":" FNR " " s)
        }
    }
    next
}
FILENAME == brief {
    if ($0 ~ /^```/) { fence = !fence; next }
    if (!fence && $0 ~ /^#+ /) {
        h = $0; sub(/^#+ +/, "", h); h = trim(h)
        nh++; hl[nh] = FNR; ht[nh] = h
    }
    next
}
FILENAME == map {
    if ($0 ~ /^\| *ブリーフの見出し *\|/) { intable = 1; seen_table = 1; next }
    if (!intable) next
    if ($0 !~ /^\|/) { intable = 0; next }
    if ($0 ~ /^\|[-| :]*$/) next
    col1[trim($2)] = 1
    c4 = trim($5)
    if (c4 == "") { bad("4 列目が空: " map ":" FNR); next }
    found = (index(c4, "範囲の外") > 0)
    rest = c4
    while (match(rest, /N?FR-[0-9][0-9][0-9](〜N?FR-[0-9][0-9][0-9])?/)) {
        tok = substr(rest, RSTART, RLENGTH)
        rest = substr(rest, RSTART + RLENGTH)
        found = 1
        k = index(tok, "〜")
        if (k == 0) {
            if (!(tok in ids)) bad("requirements.md に行がない番号: " map ":" FNR " " tok)
        } else {
            a = substr(tok, 1, k - 1); b = substr(tok, k + 3)
            pa = (a ~ /^NFR/) ? "NFR-" : "FR-"
            pb = (b ~ /^NFR/) ? "NFR-" : "FR-"
            na = substr(a, length(a) - 2) + 0
            nb = substr(b, length(b) - 2) + 0
            if (pa != pb) { bad("範囲の両端の区分が違う: " map ":" FNR " " tok); continue }
            if (na > nb) { bad("範囲が逆向き: " map ":" FNR " " tok); continue }
            for (n = na; n <= nb; n++) {
                x = sprintf("%s%03d", pa, n)
                if (!(x in ids)) bad("requirements.md に行がない番号: " map ":" FNR " " x)
            }
        }
    }
    if (!found) bad("4 列目に番号も範囲の外もない: " map ":" FNR)
    next
}
END {
    if (!seen_table) bad("対応の表がない: " map)
    else for (i = 1; i <= nh; i++)
        if (!(ht[i] in col1)) bad("表にない見出し: " brief ":" hl[i] " " ht[i])
    if (nbad > 0) exit 1
    print "brief-map: ok"
}' "$req" "$brief" "$map"
