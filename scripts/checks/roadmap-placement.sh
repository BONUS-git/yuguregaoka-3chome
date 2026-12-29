#!/bin/sh
# TC-122（NFR-096、REQ-087、YGO-205、G-128）: 開発ロードマップの置き場と中身の確かめ。
# 何も書かない。`test-results/` を読み書きしない。別のプロセスで動かす。
# TC-111 が受け持つ規則（どの FR もどこかに入ること・今の M と mvp (b) の最初の表・§8 の要回答）は書かない。
# 規則（読み方の細部は [assumed]）:
# (1) .ai/roadmap.md §2 の「段階」の表に MVP・段階 2・段階 3 の行が 1 つずつある（段階の名前は「（」より前）。
#     §5・§6 の `### 段階` の表に ID の行（S2-<n>／S3-<n>）が 1 つ以上あり、機能の列（3 列目）と主な変更の列（4 列目）が空でない。
#     `### 依存` の表に、段階の表の各 ID の行（1 列目の最初の語で比べる）があり、前に要るものの列が空でない。
#     `### 受け入れ条件` の表に B-NN（§5）・C-NN（§6）の行が 1 つ以上ある。
#     §4 の段階の表・依存の表・A-NN は TC-111（roadmap.sh の規則 (3)）が確かめるので、ここでは読まない。
#     §4 の `- M1:`〜`- M6:` の行に FR が 1 つ以上ある（M0 は FR なしでよい。TC-111 は確かめない）。
# (2) §4 の `- M<n>:` の行の FR の集まりが、.ai/mvp.md (b) の `### MVP の M…` の表の FR の列と同じ（`〜` は広げ、`—` は無視する）。
#     FR を持つ M（M0 と (b) の見出しの M を除く）が表にないのも失敗。
# (3) .ai/features.md §2 の各機能の段階（「（」より前）が、roadmap.md §2 の一覧でその機能が入っている段階と同じ。
#     直後が ` の FR-` の F-NN は FR の一部の行なので数えない。2 回ある F-NN・一方にだけある F-NN は失敗。
# (4) 見出しのうち「見積もり」を含むものは、`### §9.1 ` で始まり「外部 LLM」を含む 1 つだけ。
#     セルがちょうど `実装済み`・`未実装`・`暫定対応` の表（進捗の写し）がない。
# (5) .ai/tickets/ の最初の 6 行に `M: M1` と `種類: 実装` があるチケットは、どれも §4 の表の行の 1 列目の最初の語にある。
#     順は git の履歴で確かめず、roadmap.md があることで足りるとする。
# コードの囲み（```）の中は読まない。入力がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

roadmap=.ai/roadmap.md
features=.ai/features.md
mvp=.ai/mvp.md
tdir=.ai/tickets

for f in "$roadmap" "$features" "$mvp"; do
    if [ ! -f "$f" ]; then
        echo "roadmap-placement: ファイルがない: $f" >&2
        exit 1
    fi
done
if [ ! -d "$tdir" ]; then
    echo "roadmap-placement: ディレクトリがない: $tdir" >&2
    exit 1
fi
set -- "$tdir"/*.md
if [ ! -f "$1" ]; then
    echo "roadmap-placement: チケットがない: $tdir" >&2
    exit 1
fi

tickets=$(awk '
FNR == 1 { id = $2; m = 0; k = 0; done = 0 }
FNR <= 6 {
    if ($0 ~ /^M: M1[ \t]*$/) m = 1
    if ($0 ~ /^種類: 実装[ \t]*$/) k = 1
    if (m && k && !done) { print id; done = 1 }
}' "$@" | tr '\n' ' ')

awk -v tickets="$tickets" '
function bad(msg) { print "roadmap-placement: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/[ \t]/, "", s); return s }
function cut(s,   p) { p = index(s, "（"); if (p > 0) s = substr(s, 1, p - 1); return trim(s) }
function cells(line) { gsub(/\\\|/, "\001", line); return split(line, c, "|") }
function idok(s, id) {
    if (s == 4) return id ~ /^M[0-9]+$/
    if (s == 5) return id ~ /^S2-[0-9]+$/
    return id ~ /^S3-[0-9]+$/
}
function firstword(x,   w) { gsub(/^[ \t]+/, "", x); split(x, w, /[ \t]+/); return w[1] }
function addfr(src, m, s,   rest, lo, hi, n, k) {
    rest = s
    while (match(rest, /FR-[0-9]+/)) {
        lo = substr(rest, RSTART + 3, RLENGTH - 3) + 0
        rest = substr(rest, RSTART + RLENGTH)
        hi = lo
        if (index(rest, "〜FR-") == 1 && substr(rest, 7, 1) ~ /[0-9]/) {
            rest = substr(rest, 4)
            match(rest, /FR-[0-9]+/)
            hi = substr(rest, RSTART + 3, RLENGTH - 3) + 0
            rest = substr(rest, RSTART + RLENGTH)
            if (hi < lo || hi - lo > 1000) hi = lo
        }
        for (n = lo; n <= hi; n++) {
            k = sprintf("%03d", n)
            if (src == "r") {
                if (!((m, k) in rfr)) { rfr[m, k] = 1; rl[m] = rl[m] " " k }
            } else {
                if (!((m, k) in vfr)) { vfr[m, k] = 1; vl[m] = vl[m] " " k }
            }
        }
    }
}
BEGIN { nbad = 0; f = 0; nest = 0; nv = 0; nfeat = 0 }
FNR == 1 { fence = 0; f++; sec = 0; ss = ""; inb = 0 }
/^```/ { fence = !fence; next }
fence { next }

# --- roadmap.md ---
f == 1 && /^#+ / {
    if (index($0, "見積もり") > 0) { nest++; hd = $0; hds = hds " [" $0 "]" }
}
f == 1 && /^## / {
    sec = 0; ss = ""
    if (index($0, "## §2 ") == 1) sec = 2
    if (index($0, "## §4 ") == 1) sec = 4
    if (index($0, "## §5 ") == 1) sec = 5
    if (index($0, "## §6 ") == 1) sec = 6
    next
}
f == 1 && /^### / {
    if ($0 == "### 段階") ss = "stage"
    else if ($0 == "### 依存") ss = "dep"
    else if ($0 == "### 受け入れ条件") ss = "acc"
    else ss = "x"
    next
}
f == 1 && /^\|/ {
    n = cells($0)
    for (i = 2; i < n; i++) {
        v = trim(c[i])
        if (v == "実装済み" || v == "未実装" || v == "暫定対応")
            bad("roadmap.md の " FNR " 行に進捗の状態の語（" v "）だけのセルがある（進捗の写しは status.md に置く）")
    }
}
f == 1 && sec == 2 && ss == "" && /^\|/ {
    cells($0)
    s = cut(c[2])
    if (s == "MVP" || s == "段階2" || s == "段階3" || s == "このフェーズの範囲外") {
        nstage[s]++
        rest = c[3]
        while (match(rest, /F-[0-9]+/)) {
            id = substr(rest, RSTART, RLENGTH)
            rest = substr(rest, RSTART + RLENGTH)
            if (index(rest, " の FR-") == 1) continue
            if (id in rstage) bad(id ": roadmap.md §2 の一覧に 2 回ある（" rstage[id] " と " s "）")
            else rstage[id] = s
        }
    }
}
f == 1 && (sec == 5 || sec == 6) && ss == "stage" && /^\|/ {
    cells($0)
    id = trim(c[2])
    if (idok(sec, id)) {
        if ((sec, id) in stg) bad(id ": 段階の表に 2 回ある")
        else { stg[sec, id] = 1; sl[sec] = sl[sec] " " id }
        if (trim(c[3]) == "") bad(id ": 段階の表の機能の列が空")
        if (trim(c[4]) == "") bad(id ": 段階の表の主な変更の列が空")
    }
}
f == 1 && (sec == 5 || sec == 6) && ss == "dep" && /^\|/ {
    cells($0)
    id = firstword(c[2])
    if (idok(sec, id)) {
        dep[sec, id] = 1
        if (trim(c[3]) == "") bad(id ": 依存の表の前に要るものが空")
    }
}
f == 1 && (sec == 5 || sec == 6) && ss == "acc" && /^\|/ {
    cells($0)
    id = trim(c[2])
    L = (sec == 5) ? "B" : "C"
    if (id ~ ("^" L "-[0-9]+$")) {
        acc[sec]++
        if (trim(c[3]) == "") bad(id ": 受け入れ条件の条件が空")
    }
}
f == 1 && sec == 4 && /^- M[0-9]+: / {
    p = index($0, ":")
    m = substr($0, 3, p - 3)
    mline[m] = 1
    addfr("r", m, substr($0, p + 1))
}
f == 1 && sec == 4 && /^\|/ {
    cells($0)
    w1 = firstword(c[2])
    if (w1 ~ /^YGO-[0-9]+$/) tid[w1] = 1
}

# --- features.md ---
f == 2 && /^## / { sec = (index($0, "## §2 ") == 1) ? 2 : 0; next }
f == 2 && sec == 2 && /^\| *F-[0-9]+ *\|/ {
    cells($0)
    id = trim(c[2])
    nfeat++
    if (id in fstage) bad(id ": features.md §2 に 2 回ある")
    else fstage[id] = cut(c[7])
}

# --- mvp.md ---
f == 3 && /^## / {
    inb = ($0 ~ /^## \(b\) M[0-9]+ /)
    if (inb) { split($0, w, " "); bM = w[3] }
    ss = ""
    next
}
f == 3 && /^### / { ss = (index($0, "### MVP の M") == 1) ? "tbl" : ""; next }
f == 3 && inb && ss == "tbl" && /^\|/ {
    cells($0)
    m = trim(c[2])
    if (m ~ /^M[0-9]+$/) { vseen[m] = 1; nv++; addfr("v", m, c[5]) }
}

END {
    # (1) 段階と M
    if (nstage["MVP"] != 1) bad("roadmap.md §2 の段階の表の MVP の行が " nstage["MVP"] + 0 " 個ある（1 つだけ）")
    if (nstage["段階2"] != 1) bad("roadmap.md §2 の段階の表の段階 2 の行が " nstage["段階2"] + 0 " 個ある（1 つだけ）")
    if (nstage["段階3"] != 1) bad("roadmap.md §2 の段階の表の段階 3 の行が " nstage["段階3"] + 0 " 個ある（1 つだけ）")
    # §4 の段階の表・依存の表・A-NN は TC-111（roadmap.sh の規則 (3)）が確かめるので、ここでは §5・§6 だけ読む。
    lab[5] = "§5"; lab[6] = "§6"
    ltr[5] = "B"; ltr[6] = "C"
    for (s = 5; s <= 6; s++) {
        n = split(sl[s], ids, " ")
        if (n == 0) bad(lab[s] ": 段階の表に ID の行がない")
        for (i = 1; i <= n; i++)
            if (!((s, ids[i]) in dep)) bad(ids[i] ": " lab[s] " の依存の表に行がない")
        if (acc[s] + 0 == 0) bad(lab[s] ": 受け入れ条件の表に " ltr[s] "-NN の行がない")
    }
    for (i = 1; i <= 6; i++) {
        m = "M" i
        if (!(m in mline)) bad(m ": §4 の今の M の範囲に `- " m ":` の行がない")
        else if (rl[m] == "") bad(m ": `- " m ":` の行に FR がない")
    }

    # (2) M ごとの FR
    if (nv == 0) bad("mvp.md (b) に `### MVP の M…` の M ごとの表がない")
    if (bM == "") bad("mvp.md に `## (b) M<n> の機能` の見出しがない")
    for (m in vseen) {
        if (!(m in mline)) { bad(m ": mvp.md (b) の表にあるが roadmap.md に `- " m ":` の行がない"); continue }
        n = split(vl[m], a, " ")
        for (i = 1; i <= n; i++)
            if (!((m, a[i]) in rfr)) bad(m ": mvp.md (b) の表にだけある FR-" a[i])
        n = split(rl[m], a, " ")
        for (i = 1; i <= n; i++)
            if (!((m, a[i]) in vfr)) bad(m ": roadmap.md の `- " m ":` の行にだけある FR-" a[i])
    }
    for (m in mline)
        if (rl[m] != "" && !(m in vseen) && m != "M0" && m != bM)
            bad(m ": roadmap.md に FR があるが mvp.md (b) の M ごとの表に " m " の行がない")

    # (3) 機能の段階
    if (nfeat == 0) bad("features.md §2 に機能の表がない")
    for (id in fstage) {
        if (!(id in rstage)) bad(id ": features.md §2 にあり roadmap.md §2 の一覧にない")
        else if (fstage[id] != rstage[id])
            bad(id ": features.md §2 の段階（" fstage[id] "）と roadmap.md §2 の一覧（" rstage[id] "）が食い違う")
    }
    for (id in rstage)
        if (!(id in fstage)) bad(id ": roadmap.md §2 の一覧にだけある（features.md §2 にない）")

    # (4) 置き場
    if (nest == 0) bad("§9.1 の外部 LLM の費用の見積もりの節がない")
    else if (nest > 1) bad("費用の見積もりの見出しが " nest " 個ある（§9.1 だけにする）:" hds)
    else if (index(hd, "### §9.1 ") != 1 || index(hd, "外部 LLM") == 0) bad("費用の見積もりの節が §9.1 にない: " hd)

    # (5) 実装のチケット
    n = split(tickets, ta, " ")
    if (n == 0) bad("M1 の実装のチケットがない")
    for (i = 1; i <= n; i++)
        if (!(ta[i] in tid)) bad(ta[i] ": M1 の実装のチケットが roadmap.md §4 の表の行にない")

    if (nbad > 0) exit 1
}' "$roadmap" "$features" "$mvp" || exit 1

echo "roadmap-placement: ok"
