#!/bin/sh
# TC-108（NFR-111、REQ-046、YGO-190、G-126）: FR・NFR の番号と機能・段階の対応の確かめ。何も書かない。別のプロセスで動かす。
# (1) .ai/requirements.md の FR・NFR の行（表の ID の列）の番号が重ならない。
# (2) 各 FR が .ai/features.md §2 の機能（F-NN）の FR の列に 1 つ以上あり、その機能に段階があり、
#     段階が .ai/roadmap.md §2 の段階の一覧（1 列目が「段階」の表）にある。段階は「（」から後ろを除いて比べる [assumed]。
# (3) features.md §2 の機能が持つ FR は、requirements.md に行があり、requirements.md §3 の節の見出しの最後の括弧
#     （FR-NNN〜FR-NNN は中の番号も、個別の番号）の中にある。features.md §6 の NFR も requirements.md に行がある。
#     FR の列に NFR があれば失敗にする。FR の行が 0・機能の行が 0 も失敗にする [assumed]。
# 入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

req=.ai/requirements.md
road=.ai/roadmap.md
feat=.ai/features.md

for f in "$req" "$road" "$feat"; do
    if [ ! -f "$f" ]; then
        echo "fr-feature-stage: ファイルがない: $f" >&2
        exit 1
    fi
done

awk -F'|' -v req="$req" -v road="$road" -v feat="$feat" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "fr-feature-stage: " msg > "/dev/stderr"; nbad++ }
# 番号と範囲（FR-NNN〜FR-NNN）を arr に集める
function collect(text, arr,    rest, tok, k, a, b, pa, na, nb, n) {
    rest = text
    while (match(rest, /N?FR-[0-9][0-9][0-9](〜N?FR-[0-9][0-9][0-9])?/)) {
        tok = substr(rest, RSTART, RLENGTH)
        rest = substr(rest, RSTART + RLENGTH)
        k = index(tok, "〜")
        if (k == 0) { arr[tok] = 1; continue }
        a = substr(tok, 1, k - 1); b = substr(tok, k + 3)
        pa = (a ~ /^NFR/) ? "NFR-" : "FR-"
        na = substr(a, length(a) - 2) + 0
        nb = substr(b, length(b) - 2) + 0
        if ((b ~ /^NFR/) != (a ~ /^NFR/)) { bad("範囲の両端の種類が違う: " tok); continue }
        if (na > nb) { bad("範囲の向きが逆: " tok); continue }
        for (n = na; n <= nb; n++) arr[sprintf("%s%03d", pa, n)] = 1
    }
}
BEGIN { nbad = 0; nreq = 0; nfr = 0; nfeat = 0; nord = 0; nstage = 0; seen_stage = 0 }
FILENAME == req {
    if ($0 ~ /^## /) insec3 = ($0 ~ /^## 3\./)
    if (insec3 && $0 ~ /^### /) {
        h = $0
        while ((p = index(h, "(")) > 0) h = substr(h, p + 1)
        collect(h, heading)
    }
    if ($0 ~ /^\| *N?FR-[0-9][0-9][0-9] *\|/) {
        id = trim($2)
        if (id in ids) bad("番号が重なる: " id "（" req ":" ids[id] "・" FNR "）")
        else { ids[id] = FNR; ord[++nord] = id }
        if (id ~ /^FR/) nfr++
    }
    next
}
FILENAME == road {
    if ($0 ~ /^## /) insec2r = ($0 ~ /^## §2/)
    if (!insec2r) { intable = 0; next }
    if ($0 ~ /^\| *段階 *\|/) { intable = 1; seen_stage = 1; next }
    if (!intable) next
    if ($0 !~ /^\|/) { intable = 0; next }
    if ($0 ~ /^\|[-| :]*$/) next
    s = trim($2); sub(/（.*/, "", s); s = trim(s)
    stages[s] = 1; nstage++
    next
}
FILENAME == feat {
    if ($0 ~ /^## /) { insec2 = ($0 ~ /^## §2/); insec6 = ($0 ~ /^## §6/) }
    if (insec2) {
        if ($0 ~ /^\| *ID *\|/) {
            for (i = 2; i <= NF; i++) {
                c = trim($i)
                if (c == "FR") fcol = i
                if (c == "段階") scol = i
            }
            next
        }
        if ($0 ~ /^\| *F-[0-9][0-9] *\|/ && fcol > 0 && scol > 0) {
            fid = trim($2)
            if (fid in seenf) { bad("機能の番号が重なる: " fid "（" feat ":" FNR "）"); next }
            seenf[fid] = 1; fl[++nfeat] = fid
            st = trim($scol); sub(/（.*/, "", st); st = trim(st)
            fstage[fid] = st
            delete tmp
            collect($fcol, tmp)
            for (x in tmp) {
                if (x ~ /^NFR/) bad("FR の列に NFR がある: " fid " " x)
                else { infeat[x] = infeat[x] " " fid; fpairs[++np] = x SUBSEP fid }
            }
        }
    }
    if (insec6 && $0 !~ /^[|#]/) {
        rest = $0
        while (match(rest, /NFR-[0-9][0-9][0-9]/)) {
            n6[substr(rest, RSTART, RLENGTH)] = 1
            rest = substr(rest, RSTART + RLENGTH)
        }
    }
    next
}
END {
    if (nfr == 0) bad("FR の行がない: " req)
    if (nfeat == 0) bad("機能の行がない: " feat " §2")
    if (!seen_stage) bad("段階の一覧の表がない: " road " §2")
    for (i = 1; i <= nord; i++) {
        id = ord[i]
        if (id ~ /^FR/ && !(id in infeat) && nfeat > 0) bad("機能のない FR: " id)
    }
    for (i = 1; i <= nfeat; i++) {
        f = fl[i]
        if (fstage[f] == "") bad("段階のない機能: " f)
        else if (seen_stage && !(fstage[f] in stages)) bad("段階が roadmap.md §2 の段階の一覧にない: " f " " fstage[f])
    }
    for (i = 1; i <= np; i++) {
        split(fpairs[i], pr, SUBSEP)
        x = pr[1]; f = pr[2]
        if (!(x in ids)) bad("requirements.md に行がない FR: " x "（" f "）")
        else if (!(x in heading)) bad("requirements.md §3 の節の見出しにない FR: " x "（" f "）")
    }
    for (x in n6)
        if (!(x in ids)) bad("requirements.md に行がない NFR（features.md §6）: " x)
    if (nbad > 0) exit 1
    print "fr-feature-stage: ok"
}' "$req" "$road" "$feat"
