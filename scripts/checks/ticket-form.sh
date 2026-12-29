#!/bin/sh
# TC-157（NFR-063、YGO-234、G-061）: チケットの見出しの形・gaps の表の形・M1 の FR が api・db・async に出ること。
# 何も書かない（test-results/ も読み書きしない）。別のプロセスで動かす。
# 規則:
# (1) .ai/tickets/ の名前は `YGO-<数字>-<題>.md`。番号が 219 以上のものだけ読む `[assumed]`
#     （YGO-001〜YGO-218 は 7 行の形でないものが多く、M1 のチケットは M1 の変更の範囲で直せないため）。
#     1 行目は `# YGO-NNN <題>`（NNN はファイル名の ID と同じ）、2〜7 行目は `状態: `・`M: `・`種類: `・`担当: `・
#     `親: `・`依存: ` の順で、値が空でない。読んだチケットが 0 件なら失敗。
# (2) .ai/gaps.md の表は、見出しの行（ID・仕分け・向かう M・理由・出どころ）があり、続く各行が 5 セルで 1 列目が `G-NNN`。
#     セルの中の `\|` は区切りにしない。行が 0 件、または表の外に `| G-` の行があれば失敗。コードの囲み（```）の中は読まない。
# (3) .ai/roadmap.md の `- M1: ` の行がちょうど 1 行あり、その FR が 1 件以上。各 FR が api.md・db.md・async.md の
#     どれかに出る `[assumed]`（3 つすべてには出ない FR があり、型と例外の応答まで確かめるのは TC-110 の受け持ち）。
# 入力がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

tickets=.ai/tickets
gaps=.ai/gaps.md
roadmap=.ai/roadmap.md
nbad=0

bad() {
    echo "ticket-form: $1" >&2
    nbad=$((nbad + 1))
}

for p in "$gaps" "$roadmap" .ai/api.md .ai/db.md .ai/async.md; do
    [ -f "$p" ] || bad "ファイルがない: $p"
done
[ -d "$tickets" ] || bad "ディレクトリがない: $tickets"
if [ "$nbad" -gt 0 ]; then
    exit 1
fi

# (1) チケット
nread=0
for f in "$tickets"/*; do
    [ -e "$f" ] || continue
    base=${f##*/}
    if ! printf '%s\n' "$base" | grep -Eq '^YGO-[0-9]+-.+\.md$'; then
        bad "チケットの名前の形が合わない: $base"
        continue
    fi
    rest=${base#YGO-}
    num=${rest%%-*}
    val=$(expr "$num" + 0 || true)
    [ "$val" -ge 219 ] || continue
    nread=$((nread + 1))
    awk -v id="YGO-$num" -v base="$base" '
    function bad(msg) { print "ticket-form: " base ": " msg > "/dev/stderr"; nbad++ }
    BEGIN {
        nbad = 0
        lab[2] = "状態: "; lab[3] = "M: "; lab[4] = "種類: "; lab[5] = "担当: "; lab[6] = "親: "; lab[7] = "依存: "
    }
    NR == 1 {
        pre = "# " id " "
        if (index($0, pre) != 1 || substr($0, length(pre) + 1) ~ /^[ \t]*$/) bad("1 行目が `# " id " <題>` の形でない")
        next
    }
    NR >= 2 && NR <= 7 {
        if (index($0, lab[NR]) != 1) bad(NR " 行目が `" lab[NR] "` で始まらない")
        else if (substr($0, length(lab[NR]) + 1) ~ /^[ \t]*$/) bad(NR " 行目の値が空")
    }
    END {
        if (NR < 7) bad("7 行に足りない")
        if (nbad > 0) exit 1
    }' "$f" || nbad=$((nbad + 1))
done
if [ "$nread" -eq 0 ]; then
    bad "ID が YGO-219 以降のチケットが 0 件"
fi

# (2) gaps の表
awk '
function bad(msg) { print "ticket-form: gaps.md: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/[ \t]/, "", s); return s }
BEGIN { nbad = 0; hdr = 0; intbl = 0; nrow = 0 }
/^```/ { fence = !fence; next }
fence { next }
{
    if ($0 !~ /^\|/) { if (hdr) intbl = 0; next }
    line = $0
    gsub(/\\\|/, "\001", line)
    n = split(line, c, "|")
    if (!hdr) {
        if (trim(c[2]) == "ID" && trim(c[3]) == "仕分け" && trim(c[4]) == "向かうM" && trim(c[5]) == "理由" && trim(c[6]) == "出どころ") hdr = 1
        if (hdr) intbl = 1
        next
    }
    id = trim(c[2])
    if (!intbl) {
        if (id ~ /^G-/) bad("表の外に G- の行がある: " id)
        next
    }
    if (id ~ /^-+$/) next
    nrow++
    cells = n - 2
    if (line !~ /\|[ \t]*$/) cells = n - 1
    if (cells != 5) bad(id ": 列が " cells " つ（5 つでない）")
    if (id !~ /^G-[0-9]+$/) bad("1 列目が G-NNN の形でない: " id)
}
END {
    if (!hdr) bad("表の見出しの行がない")
    else if (nrow == 0) bad("表に行がない")
    if (nbad > 0) exit 1
}' "$gaps" || nbad=$((nbad + 1))

# (3) M1 の FR
nm1=$(grep -c '^- M1: ' "$roadmap" || true)
if [ "$nm1" -ne 1 ]; then
    bad "roadmap.md の '- M1: ' の行が $nm1 行（1 行だけ要る）"
else
    frs=$(grep '^- M1: ' "$roadmap" | grep -o 'FR-[0-9][0-9]*' | sort -u || true)
    if [ -z "$frs" ]; then
        bad "roadmap.md の M1 の行に FR がない"
    fi
    for fr in $frs; do
        found=0
        for d in .ai/api.md .ai/db.md .ai/async.md; do
            if grep -Eq "(^|[^A-Za-z0-9])$fr([^0-9]|\$)" "$d"; then
                found=1
                break
            fi
        done
        [ "$found" -eq 1 ] || bad "$fr が api.md・db.md・async.md のどれにも出ない"
    done
fi

if [ "$nbad" -gt 0 ]; then
    exit 1
fi

echo "ticket-form: ok"
