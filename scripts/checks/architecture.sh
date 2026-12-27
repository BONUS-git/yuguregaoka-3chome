#!/bin/sh
# TC-118（NFR-105、REQ-082、YGO-201、G-128）: アーキテクチャの表・プロセスの割り当て・図の地図への掲載の確かめ。何も書かない。別のプロセスで動かす。
# 規則:
# (1) .ai/architecture.md の、見出しの行が `| ID | 要素 |` で始まる最初の表に `| C<n> |` の行がある。
#     見出しの行がない・行が 0・同じ ID が 2 回は失敗にする [assumed]。コードの囲み（```）の中は読まない [assumed]。
# (2) その表の `動くプロセス` の列（位置は見出しの行から求める [assumed]）が、どの行も空でなく、`web` を含む行と
#     `worker` を含む行が 1 つ以上ある。列がない・空の行がある・web か worker が 1 つもないは失敗にする。`—` は割り当てに入れてよい [assumed]。
# (3) .ai/diagrams/ の 1 段目の普通のファイルが 1 つ以上あり、どれも .ai/INDEX.md の「## 図（`.ai/diagrams/`）」の節の
#     表の最初の列に `.ai/diagrams/<ファイル>` として載っている。節がない・地図にない図は失敗にする。
# 入力（architecture.md・INDEX.md・diagrams/）がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

arch=.ai/architecture.md
index=.ai/INDEX.md
dir=.ai/diagrams
rc=0

for p in "$arch" "$index"; do
    if [ ! -f "$p" ]; then
        echo "architecture: ファイルがない: $p" >&2
        exit 1
    fi
done
if [ ! -d "$dir" ]; then
    echo "architecture: ディレクトリがない: $dir" >&2
    exit 1
fi

# (1)(2)
awk -F'|' '
function bad(msg) { print "architecture: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/^[ \t\r]+|[ \t\r]+$/, "", s); return s }
BEGIN { nbad = 0; state = 0; col = 0; nrow = 0; web = 0; worker = 0 }
/^```/ { fence = !fence; next }
fence { next }
state == 0 && /^\| *ID *\| *要素 *\|/ {
    state = 1
    for (i = 2; i < NF; i++) if (trim($i) == "動くプロセス") col = i
    next
}
state == 1 {
    if ($0 !~ /^\|/) { state = 2; next }
    if ($0 ~ /^\| *:?-+/) next
    if ($0 ~ /^\| *C[0-9]+ *\|/) {
        id = trim($2)
        if (id in seen) bad("ID が重なる: " id)
        seen[id] = 1
        nrow++
        if (col > 0) {
            v = trim($col)
            if (v == "") bad("プロセスの割り当てが空: " id)
            if (v ~ /web/) web = 1
            if (v ~ /worker/) worker = 1
        }
    }
}
END {
    if (state == 0) bad("コンポーネントの表の見出しの行（| ID | 要素 |）がない: .ai/architecture.md")
    else {
        if (nrow == 0) bad("コンポーネントの表に C<n> の行がない: .ai/architecture.md")
        if (col == 0) bad("表に「動くプロセス」の列がない: .ai/architecture.md")
        else if (nrow > 0) {
            if (!web) bad("web の割り当てがない: .ai/architecture.md")
            if (!worker) bad("worker の割り当てがない: .ai/architecture.md")
        }
    }
    if (nbad > 0) exit 1
}' "$arch" || rc=1

# (3)
col1=$(awk -F'|' '
/^## / { sec = (index($0, "## 図（`.ai/diagrams/`）") == 1); next }
sec && /^\|/ { c = $2; gsub(/^[ \t\r]+|[ \t\r]+$/, "", c); print c }
' "$index")
if ! grep -q '^## 図（`.ai/diagrams/`）' "$index"; then
    echo "architecture: .ai/INDEX.md に「## 図（\`.ai/diagrams/\`）」の節がない" >&2
    rc=1
fi
n=0
for f in "$dir"/*; do
    [ -f "$f" ] || continue
    n=$((n + 1))
    if ! printf '%s\n' "$col1" | grep -qF -- "\`$f\`"; then
        echo "architecture: 地図にない図: $f" >&2
        rc=1
    fi
done
if [ "$n" -eq 0 ]; then
    echo "architecture: 図がない: $dir" >&2
    rc=1
fi

if [ "$rc" -ne 0 ]; then
    exit 1
fi
echo "architecture: ok"
