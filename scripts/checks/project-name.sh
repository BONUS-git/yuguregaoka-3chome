#!/bin/sh
# TC-105（NFR-093、REQ-001、YGO-187、G-126）: 名前「夕暮ヶ丘三丁目」の確かめ。何も書かない。別のプロセスで動かす。
# (1) .ai/brief.md を除くテキストのファイルで、原文の題が当たる箇所は、その箇所より前に閉じていない「」がある
#     （「」の中の引用）か、.ai/brief-map.md の表の 1 列目だけ。ほかはファイル:行を出す。
#     「」の中かどうかは、当たる箇所ごとに数える [assumed]。
# (2) ./index.html と .ai/design/mock/ の各 HTML の <title>（1 行に書かれている前提 [assumed]）に名前が入っている。
#     index.html がなければ失敗にする。src/client の document.title の代入は、同じ行に名前があること [assumed]。
# 台本とテスト自身が検索のパターンを持つので、パターンは文字列を分けて組む。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

name='夕暮ヶ丘三丁目'
p1='昭和'
pat="${p1}SNS"
bad=0

# (1) 原文の題の確かめ
list=$(mktemp)
trap 'rm -f "$list"' EXIT INT TERM HUP
find . \( -name .git -o -name node_modules -o -name test-results -o -name dist \) -prune -o \
    -type f ! -path ./.ai/brief.md -exec grep -lIF -e "$pat" {} + > "$list" 2> /dev/null || true

while IFS= read -r file; do
    [ -n "$file" ] || continue
    out=$(awk -v pat="$pat" -v f="$file" '
    {
        line = $0; off = 0; rest = line
        while ((i = index(rest, pat)) > 0) {
            pos = off + i - 1
            prefix = substr(line, 1, pos)
            open = gsub(/「/, "", prefix)
            prefix = substr(line, 1, pos)
            close_n = gsub(/」/, "", prefix)
            ok = (open > close_n)
            if (!ok && f == "./.ai/brief-map.md" && substr(line, 1, 1) == "|") {
                tail = substr(line, 2)
                p2 = index(tail, "|") + 1
                if (pos < p2) ok = 1
            }
            if (!ok) { print f ":" NR; break }
            off = pos + length(pat)
            rest = substr(line, off + 1)
        }
    }' "$file")
    if [ -n "$out" ]; then
        printf '%s\n' "$out" | sed 's|^\./||' | while IFS= read -r l; do
            echo "project-name: 原文の題が引用の外にある: $l" >&2
        done
        bad=1
    fi
done < "$list"

# (2) title の確かめ
if [ ! -f ./index.html ]; then
    echo "project-name: index.html がない（title を確かめられない）" >&2
    bad=1
fi
htmls=$(find ./index.html ./.ai/design/mock -type f -name '*.html' 2> /dev/null || true)
for h in $htmls; do
    if ! grep -qi "<title>[^<]*${name}" "$h"; then
        echo "project-name: title に名前がない: ${h#./}" >&2
        bad=1
    fi
done
if [ -d src/client ]; then
    dt=$(grep -rnI 'document\.title *=' src/client 2> /dev/null | grep -vF -e "$name" || true)
    if [ -n "$dt" ]; then
        printf '%s\n' "$dt" | while IFS= read -r l; do
            echo "project-name: document.title の代入に名前がない: $l" >&2
        done
        bad=1
    fi
fi

if [ "$bad" -ne 0 ]; then
    exit 1
fi
echo 'project-name: ok'
