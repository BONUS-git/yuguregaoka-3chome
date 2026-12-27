#!/bin/sh
# TC-111（NFR-096、REQ-050、YGO-194、G-127）: ロードマップの確かめ。何も書かない（test-results/ も読み書きしない）。別のプロセスで動かす。
# (1) .ai/requirements.md のどの FR も、次のどれかに入っている [assumed]。
#     M: .ai/roadmap.md §4 の「今の M の範囲」の `- M<n>:` の行。
#     段階 2・3: roadmap.md §2 の段階の一覧の「段階 2」「段階 3」の行（F-NN は features.md §2 の FR の列で FR に引く）と §5・§6 の本文。
#     範囲の外: §2 の「範囲外」の行（F-NN は同じく引く）と §7 の表の 1 列目。
#     `- M<n>:` の行の FR が requirements.md にない・同じ M の行が 2 つある、も失敗にする。
# (2) 今の M（roadmap.md の「今の M は M<n>。」）の `- M<n>:` の行の FR が、mvp.md の「(b) M<n> の機能」の最初の表の FR の列と、番号の集まりとして同じ。
# (3) §4 の表の各 M（M0〜）に、範囲（含めるもの）・依存の表の行・受け入れ条件（A-NN。MVP で共通、番号が重ならない）がある。
#     `- M<n>:` の行と表は対応する（表にない M の行は「FR なし」だけ）。open-questions.md §2 で要回答の OQ は、
#     roadmap.md §8 の行に書かれ、本文に `- 止める M: M<n>` があれば同じ行にその M も書かれている。
# 入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

req=.ai/requirements.md
feat=.ai/features.md
road=.ai/roadmap.md
mvp=.ai/mvp.md
oqf=.ai/open-questions.md

for f in "$req" "$feat" "$road" "$mvp" "$oqf"; do
    if [ ! -f "$f" ]; then
        echo "roadmap: ファイルがない: $f" >&2
        exit 1
    fi
done

awk -F'|' -v req="$req" -v feat="$feat" -v road="$road" -v mvp="$mvp" -v oqf="$oqf" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "roadmap: " msg > "/dev/stderr"; nbad++ }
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
BEGIN { nbad = 0; nord = 0; nm = 0; ntr = 0; na = 0; nstg = 0; seen_stage = 0; seen8 = 0; seen_b = 0; nans = 0 }

FILENAME == req {
    if ($0 ~ /^\| *FR-[0-9][0-9][0-9] *\|/) {
        id = trim($2)
        if (!(id in ids)) { ids[id] = FNR; ord[++nord] = id }
    }
    next
}

FILENAME == feat {
    if ($0 ~ /^## /) { insec2 = ($0 ~ /^## §2/); fcol = 0 }
    if (!insec2) next
    if ($0 ~ /^\| *ID *\|/) {
        fcol = 0
        for (i = 2; i <= NF; i++) if (trim($i) == "FR") fcol = i
        next
    }
    if ($0 ~ /^\| *F-[0-9][0-9] *\|/ && fcol > 0) {
        fid = trim($2)
        delete tmp
        collect($fcol, tmp)
        for (x in tmp) if (x ~ /^FR/) ffr[fid SUBSEP x] = 1
    }
    next
}

FILENAME == road {
    if ($0 ~ /^## /) { sec = $0; sc = ""; intable = 0; hc = 0 }
    if ($0 ~ /^### /) { sc = $0; hc = 0 }
    if (sec ~ /^## §2/) {
        if ($0 ~ /^\| *段階 *\|/) { intable = 1; seen_stage = 1; next }
        if (intable) {
            if ($0 !~ /^\|/) { intable = 0; next }
            if ($0 ~ /^\|[-| :]*$/) next
            s = trim($2)
            if (s ~ /^段階 [23]/ || s ~ /範囲外/) {
                nstg++
                rest = $3
                while (match(rest, /F-[0-9][0-9]/)) {
                    stagef[substr(rest, RSTART, RLENGTH)] = 1
                    rest = substr(rest, RSTART + RLENGTH)
                }
                delete tmp
                collect($3, tmp)
                for (x in tmp) cov[x] = 1
            }
        }
        next
    }
    if (sec ~ /^## §4/) {
        if (sc ~ /^### 今の M の範囲/) {
            t = $0
            if (match(t, /今の M は M[0-9]+/)) {
                t = substr(t, RSTART, RLENGTH)
                match(t, /M[0-9]+$/)
                cur = substr(t, RSTART)
            }
            if ($0 ~ /^- M[0-9]+: /) {
                match($0, /^- M[0-9]+/)
                mlen = RLENGTH
                m = substr($0, 3, mlen - 2)
                text = substr($0, mlen + 3)
                if (m in mline) bad("同じ M の行が 2 つある: " m)
                else { mline[m] = 1; mord[++nm] = m }
                if (index(text, "FR なし") > 0) mnofr[m] = 1
                delete tmp
                collect(text, tmp)
                for (x in tmp) if (x ~ /^FR/) { mfr[m SUBSEP x] = 1; cov[x] = 1 }
            }
        } else if (sc ~ /^### 段階 *$/) {
            if ($0 ~ /^\| *ID *\|/) {
                hc = 0
                for (i = 2; i <= NF; i++) if (trim($i) == "含めるもの") hc = i
                next
            }
            if ($0 ~ /^\| *M[0-9]+ *\|/) {
                m = trim($2)
                trow[m] = 1; trord[++ntr] = m
                if (hc == 0 || trim($hc) == "") bad("範囲（含めるもの）が空: " m "（" road " §4 の表）")
            }
        } else if (sc ~ /^### 依存/) {
            if ($0 ~ /^\| *M[0-9]+ *\|/) drow[trim($2)] = 1
        } else if (sc ~ /^### 受け入れ条件/) {
            if ($0 ~ /^\| *A-[0-9]+ *\|/) {
                id = trim($2)
                if (id in arow) bad("受け入れ条件の番号が重なる: " id)
                else { arow[id] = 1; na++ }
            }
        }
        next
    }
    if (sec ~ /^## §[56]/) {
        if ($0 !~ /^#/) {
            delete tmp
            collect($0, tmp)
            for (x in tmp) cov[x] = 1
        }
        next
    }
    if (sec ~ /^## §7/) {
        if ($0 ~ /^\|/) {
            delete tmp
            collect($2, tmp)
            for (x in tmp) cov[x] = 1
        }
        next
    }
    if (sec ~ /^## §8/) {
        seen8 = 1
        rest = $0
        while (match(rest, /OQ-[0-9][0-9][0-9]/)) {
            id = substr(rest, RSTART, RLENGTH)
            rest = substr(rest, RSTART + RLENGTH)
            s8[id] = s8[id] SUBSEP $0
        }
        next
    }
    next
}

FILENAME == mvp {
    if ($0 ~ /^## /) {
        inb = ($0 ~ /^## \(b\) /)
        if (inb) {
            seen_b = 1; ts = 0
            if (match($0, /M[0-9]+/)) bm = substr($0, RSTART, RLENGTH)
        }
        next
    }
    if (!inb || ts == 2) next
    if ($0 ~ /^\|/) {
        if (ts == 0) {
            ts = 1; mfc = 0
            for (i = 2; i <= NF; i++) if (trim($i) == "FR") mfc = i
            next
        }
        if ($0 ~ /^\|[-| :]*$/) next
        if (mfc > 0) {
            delete tmp
            collect($mfc, tmp)
            for (x in tmp) if (x ~ /^FR/) mvpfr[x] = 1
        }
        next
    }
    if (ts == 1) ts = 2
    next
}

FILENAME == oqf {
    if ($0 ~ /^## /) insecq2 = ($0 ~ /^## §2/)
    if ($0 ~ /^#+ /) {
        curoq = ""
        if ($0 ~ /^### OQ-[0-9]+/) { match($0, /OQ-[0-9]+/); curoq = substr($0, RSTART, RLENGTH) }
        next
    }
    if (insecq2) {
        if ($0 ~ /^\| *ID *\|/) {
            qc = 0
            for (i = 2; i <= NF; i++) if (trim($i) == "扱い") qc = i
            next
        }
        if ($0 ~ /^\| *OQ-[0-9]+ *\|/ && qc > 0 && trim($qc) == "要回答") {
            id = trim($2)
            if (!(id in ans)) { ans[id] = 1; aord[++nans] = id }
        }
        next
    }
    if (curoq != "" && $0 ~ /^- 止める M:/) {
        rest = $0
        while (match(rest, /M[0-9]+/)) {
            stopm[curoq] = stopm[curoq] " " substr(rest, RSTART, RLENGTH)
            rest = substr(rest, RSTART + RLENGTH)
        }
    }
    next
}

END {
    if (nord == 0) bad("FR の行がない: " req)
    if (nm == 0) bad("- M<n>: の行がない: " road " §4")
    if (!seen_stage || nstg == 0) bad("段階 2・3・範囲の外の行がない: " road " §2")

    # (1) どの FR も、M・段階 2・3・範囲の外のどれかに入っている
    for (k in ffr) {
        split(k, pr, SUBSEP)
        if (pr[1] in stagef) cov[pr[2]] = 1
    }
    for (i = 1; i <= nord; i++)
        if (!(ord[i] in cov)) bad("M・段階 2・3・範囲の外のどれにも入っていない FR: " ord[i])
    for (k in mfr) {
        split(k, pr, SUBSEP)
        if (!(pr[2] in ids)) bad("requirements.md に行がない FR（" road " の - " pr[1] ": の行）: " pr[2])
    }

    # (2) 今の M の範囲が mvp.md (b) と同じ
    if (cur == "") bad("今の M の文（今の M は M<n>。）がない: " road " §4")
    else if (!(cur in mline)) bad("今の M の行（- " cur ":）がない: " road " §4")
    if (!seen_b) bad("(b) の節がない: " mvp)
    else if (cur != "" && bm != cur) bad("mvp.md (b) の M（" bm "）が今の M（" cur "）と違う")
    if (seen_b && cur != "") {
        nmv = 0
        for (x in mvpfr) nmv++
        if (nmv == 0) bad("(b) の最初の表に FR がない: " mvp)
        for (k in mfr) {
            split(k, pr, SUBSEP)
            if (pr[1] == cur && !(pr[2] in mvpfr)) bad("roadmap.md の - " cur ": にだけある（mvp.md (b) にない）: " pr[2])
        }
        for (x in mvpfr)
            if (!((cur SUBSEP x) in mfr)) bad("mvp.md (b) にだけある（roadmap.md の - " cur ": にない）: " x)
    }

    # (3) 各 M に範囲・依存・受け入れ条件・待つ要回答がある
    if (ntr == 0) bad("§4 の表に M の行がない: " road)
    for (i = 1; i <= ntr; i++) {
        m = trord[i]
        if (!(m in mline)) bad("§4 の表にある M に - " m ": の行がない: " m)
        if (!(m in drow)) bad("依存の表に行がない: " m)
    }
    for (i = 1; i <= nm; i++) {
        m = mord[i]
        if (!(m in trow) && !(m in mnofr)) bad("§4 の表に行がない M に FR がある: " m)
    }
    if (na == 0) bad("受け入れ条件（A-NN）の行がない: " road " §4")
    if (nans > 0 && !seen8) bad("§8 の節がない: " road)
    for (i = 1; i <= nans; i++) {
        id = aord[i]
        if (!(id in s8)) { bad("要回答の " id " が roadmap.md §8 に書かれていない"); continue }
        ns = split(stopm[id], sm, " ")
        nl = split(s8[id], ln, SUBSEP)
        for (j = 1; j <= ns; j++) {
            found = 0
            for (l = 1; l <= nl; l++)
                if (ln[l] != "" && (ln[l] " ") ~ (sm[j] "[^0-9]")) found = 1
            if (!found) bad("roadmap.md §8 の " id " の行に止める M（" sm[j] "）がない")
        }
    }

    if (nbad > 0) exit 1
    print "roadmap: ok"
}' "$req" "$feat" "$road" "$mvp" "$oqf"
