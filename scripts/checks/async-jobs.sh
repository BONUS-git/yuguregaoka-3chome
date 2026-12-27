#!/bin/sh
# TC-121（NFR-108、REQ-085、YGO-204、G-128）: 非同期処理設計のジョブの表のきっかけ・入力と、詳細の節の冪等・失敗の確かめ。
# 何も書かない。別のプロセスで動かす。
# 規則:
# (1) .ai/async.md の `## §2 ` の節に、セルが `ID`・`キュー名`・`きっかけ`・`入力` の順に並ぶ見出しの表があり
#     （見出しの文字列で見分けることは [assumed]）、その後の各行のきっかけの列と入力の列が空でない。
#     行のキーは、ID が `J<数字>` ならその ID、ID が `—` ならキュー名の列の逆引用符の中身。ほかの形・重なるキーは失敗。
#     セルの中の `\|` は区切りにしない。
# (2) `## §4 ` の節の中に、行のキーごとの節（`### J<数字> — ` か `` ### `キュー名` — `` の見出しから次の `###`・`##` まで）があり、
#     その節に「冪等」と「失敗」の語がある。§4 の外の見出しは数えない。
# コードの囲み（```）の中は読まない。入力（async.md）がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

doc=.ai/async.md

if [ ! -f "$doc" ]; then
    echo "async-jobs: ファイルがない: $doc" >&2
    exit 1
fi

awk '
function bad(msg) { print "async-jobs: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/[ \t]/, "", s); return s }
function addrow(key) {
    if (key in seen) { bad(key ": §2 の表にキーが重なっている"); return }
    seen[key] = 1; keys[++nrow] = key
}
BEGIN { nbad = 0; sec = 0; hdr = 0; intbl = 0; nrow = 0; cur = "" }
/^```/ { fence = !fence; next }
fence { next }
/^## / {
    sec = 0; intbl = 0; cur = ""
    if (index($0, "## §2 ") == 1) sec = 2
    if (index($0, "## §4 ") == 1) sec = 4
    next
}
sec == 2 {
    if ($0 !~ /^\|/) { intbl = 0; next }
    line = $0
    gsub(/\\\|/, "\001", line)
    split(line, c, "|")
    if (!hdr) {
        if (trim(c[2]) == "ID" && trim(c[3]) == "キュー名" && trim(c[4]) == "きっかけ" && trim(c[5]) == "入力") { hdr = 1; intbl = 1 }
        next
    }
    if (!intbl) next
    id = trim(c[2])
    if (id ~ /^-+$/) next
    if (id ~ /^J[0-9]+$/) key = id
    else if (id == "—") {
        if (match(c[3], /`[^`]+`/)) key = substr(c[3], RSTART + 1, RLENGTH - 2)
        else { bad("§2 の表の ID が — の行にキュー名がない"); next }
    } else { bad("§2 の表の ID の形が合わない: " id); next }
    before = nrow
    addrow(key)
    if (nrow == before) next
    if (trim(c[4]) == "") bad(key ": §2 のきっかけが空")
    if (trim(c[5]) == "") bad(key ": §2 の入力が空")
    next
}
sec == 4 {
    if ($0 ~ /^### /) {
        cur = ""
        if ($2 ~ /^J[0-9]+$/ && $3 == "—") cur = $2
        else if ($2 ~ /^`[^`]+`$/ && $3 == "—") cur = substr($2, 2, length($2) - 2)
        if (cur != "") has[cur, "s"] = 1
        next
    }
    if (cur == "") next
    if (index($0, "冪等") > 0) has[cur, "i"] = 1
    if (index($0, "失敗") > 0) has[cur, "f"] = 1
}
END {
    if (!hdr) bad("§2 にジョブの表がない")
    else if (nrow == 0) bad("§2 のジョブの表に行がない")
    for (i = 1; i <= nrow; i++) {
        k = keys[i]
        if (!((k, "s") in has)) { bad(k ": §4 に節がない"); continue }
        if (!((k, "i") in has)) bad(k ": §4 の節に冪等がない")
        if (!((k, "f") in has)) bad(k ": §4 の節に失敗のときの動きがない")
    }
    if (nbad > 0) exit 1
}' "$doc" || exit 1

echo "async-jobs: ok"
