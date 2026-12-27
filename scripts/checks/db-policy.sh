#!/bin/sh
# TC-119（NFR-106、REQ-083、YGO-202、G-128）: DB 設計方針の節・表の一覧・関連 ADR（内部 ID と暗号化）の確かめ。何も書かない。別のプロセスで動かす。
# 規則:
# (1) .ai/db.md に `## §1 原則` で始まる行と `## §2 論理モデル` で始まる行があり、§2 の中に `#### ` + 逆引用符 で始まる
#     表の見出しが 1 つ以上ある。コードの囲み（```）の中は読まない。見出しを固定の文字列で探すこと・表の見出しを
#     「表の一覧」の確かめにすることは [assumed]。
# (2) 囲みの外の `- 関連 ADR:` で始まる最初の行を読む。値は `,`・`、`・`・`・空白で分け、`NNNN〜MMMM`（`~` も可）は範囲として広げる。
#     4 桁の数でない値は失敗にする。0001〜0012 の番号が 1 つもない、題（ADR の 1 行目）に「暗号化」を含む ADR が
#     1 つもないは失敗にする（状態は問わない。題で見分けるのは [assumed]）。
# (3) 挙げた番号ごとに .ai/adr/NNNN-*.md がちょうど 1 つある。
# 入力（db.md・adr/）がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

db=.ai/db.md
dir=.ai/adr
rc=0

if [ ! -f "$db" ]; then
    echo "db-policy: ファイルがない: $db" >&2
    exit 1
fi
if [ ! -d "$dir" ]; then
    echo "db-policy: ディレクトリがない: $dir" >&2
    exit 1
fi

# (1)
awk '
function bad(msg) { print "db-policy: " msg > "/dev/stderr"; nbad++ }
BEGIN { nbad = 0; s1 = 0; s2 = 0; insec2 = 0; ntbl = 0 }
/^```/ { fence = !fence; next }
fence { next }
/^## / {
    insec2 = 0
    if (index($0, "## §1 原則") == 1) s1 = 1
    if (index($0, "## §2 論理モデル") == 1) { s2 = 1; insec2 = 1 }
    next
}
insec2 && /^#### `/ { ntbl++ }
END {
    if (!s1) bad("節がない: §1 原則")
    if (!s2) bad("節がない: §2 論理モデル")
    else if (ntbl == 0) bad("§2 論理モデルに表の見出し（#### `名前`）がない")
    if (nbad > 0) exit 1
}' "$db" || rc=1

# (2)
line=$(awk '/^```/ { fence = !fence; next } fence { next } /^- 関連 ADR:/ { print; exit }' "$db")
if [ -z "$line" ]; then
    echo "db-policy: 関連 ADR の行（- 関連 ADR:）がない: $db" >&2
    exit 1
fi

nums=$(printf '%s\n' "$line" | sed -e 's/^- 関連 ADR://' -e 's/〜/~/g' -e 's/、/ /g' -e 's/・/ /g' -e 's/,/ /g' | awk '
{
    for (i = 1; i <= NF; i++) {
        t = $i
        if (t ~ /^[0-9][0-9][0-9][0-9]$/) print t
        else if (t ~ /^[0-9][0-9][0-9][0-9]~[0-9][0-9][0-9][0-9]$/) {
            a = substr(t, 1, 4) + 0; b = substr(t, 6, 4) + 0
            if (a > b) print "BAD " t
            else for (n = a; n <= b; n++) printf "%04d\n", n
        } else print "BAD " t
    }
}')

has_id=0
has_enc=0
OLDIFS=$IFS
IFS='
'
for n in $nums; do
    case "$n" in
    BAD*)
        echo "db-policy: 関連 ADR の値が番号でない: ${n#BAD }" >&2
        rc=1
        continue
        ;;
    esac
    case "$n" in
    000[1-9] | 001[0-2]) has_id=1 ;;
    esac
    # (3)
    cnt=0
    first=""
    for f in "$dir"/"$n"-*.md; do
        [ -f "$f" ] || continue
        cnt=$((cnt + 1))
        first="$f"
    done
    if [ "$cnt" -eq 0 ]; then
        echo "db-policy: ADR のファイルがない: $n" >&2
        rc=1
    elif [ "$cnt" -ge 2 ]; then
        echo "db-policy: ADR のファイルが 1 つでない: $n" >&2
        rc=1
    elif head -n 1 "$first" | grep -qF '暗号化'; then
        has_enc=1
    fi
done
IFS=$OLDIFS

if [ "$has_id" -eq 0 ]; then
    echo "db-policy: 内部 ID の ADR（0001〜0012）がない: $db" >&2
    rc=1
fi
if [ "$has_enc" -eq 0 ]; then
    echo "db-policy: 暗号化の ADR がない: $db" >&2
    rc=1
fi

if [ "$rc" -ne 0 ]; then
    exit 1
fi
echo "db-policy: ok"
