#!/bin/sh
# TC-115（NFR-102、REQ-079、YGO-198、G-127）: 要求仕様書の節と印の確かめ。何も書かない。別のプロセスで動かす。
# (1) .ai/requirements.md に `## 1.`〜`## 4.` の見出しがある（コードの囲みの中は数えない。`## 10.` は `## 1.` に
#     数えない）[assumed]。
# (2) FR・NFR の行（表の ID の列）の区分（4 列目）に [explicit]・[inferred]・[assumed] がある（TC-107 の (3) と同じ規則）。
# (3) 1 行に 2 つの行がつながっている（`|| FR-NNN |`）ものは失敗にする（TC-107 の (4) と同じ規則）[assumed]。
# (4) FR・NFR の行が 0 行なら失敗にする（空の表で通さない）[assumed]。
# 入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

req=.ai/requirements.md

if [ ! -f "$req" ]; then
    echo "requirements-form: ファイルがない: $req" >&2
    exit 1
fi

awk -F'|' -v req="$req" '
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
function bad(msg) { print "requirements-form: " msg > "/dev/stderr"; nbad++ }
BEGIN { nbad = 0; fence = 0; nrows = 0 }
{
    if ($0 ~ /^```/) { fence = !fence; next }
    if (fence) next
    if ($0 ~ /^## [1-4]\.( |\r?$)/) { sec[substr($0, 4, 1)] = 1 }
    if ($0 ~ /^\| *N?FR-[0-9][0-9][0-9] *\|/) {
        nrows++
        id = trim($2)
        if ($4 !~ /\[explicit\]|\[inferred\]|\[assumed\]/) bad("印のない行: " req ":" FNR " " id)
        if (match($0, /\|\| *N?FR-[0-9][0-9][0-9] *\|/)) {
            s = substr($0, RSTART, RLENGTH); gsub(/[| ]/, "", s)
            bad("1 行に 2 つの行がある: " req ":" FNR " " s)
        }
    }
}
END {
    for (n = 1; n <= 4; n++) if (!(n in sec)) bad("見出しがない: ## " n ".")
    if (nrows == 0) bad("FR・NFR の行がない: " req)
    if (nbad > 0) exit 1
    print "requirements-form: ok"
}' "$req"
