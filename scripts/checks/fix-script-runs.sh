#!/bin/sh
# TC-112（NFR-098、REQ-053、YGO-195、G-127）: 直した問題を確かめる台本が動くことの確かめ。
# 何も書かない（一時ディレクトリだけを使う。test-results/ も読み書きしない）。別のプロセスで動かす。
# (1) scripts/check.sh の scripts/checks/ を動かす行（コメントでない行）が、台本を飛ばさず、失敗を飲まない [assumed]。
#     その行を一時ディレクトリの探りの木で動かして確かめる（.sh と .py の台本が両方動く・失敗した台本で 0 以外になる）。
#     動かす行がなければ失敗にする。
# (2) scripts/checks/ の各ファイルを、test/sh/*.sh のどれかが `scripts/checks/<名前>` のパスで挙げている [assumed]。
# (3) .ai/retros.md の「- **再発防止**」の項（次の `- **` か `## ` の前まで）が挙げる
#     scripts/checks/ の台本と test/sh/test_TC_NNN_*.sh のテストが木にある [assumed]。
# 入力のファイルがなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

chk=scripts/check.sh
retros=.ai/retros.md

for f in "$chk" "$retros"; do
    if [ ! -f "$f" ]; then
        echo "fix-script-runs: ファイルがない: $f" >&2
        exit 1
    fi
done

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP
bad=0

# (1) 動かす行
grep -v '^[[:space:]]*#' "$chk" | grep 'scripts/checks/' > "$tmp/lines" || true
if [ ! -s "$tmp/lines" ]; then
    echo "fix-script-runs: $chk に scripts/checks/ を動かす行がない（TC-112 (1)）" >&2
    exit 1
fi
lines=$(cat "$tmp/lines")

mkdir -p "$tmp/bin"
printf '#!/bin/sh\nexec sh "$@"\n' > "$tmp/bin/python3"
chmod +x "$tmp/bin/python3"

probe() {
    # $1: 木の名前、$2: a.sh の中身
    mkdir -p "$tmp/$1/scripts/checks"
    printf '%s\n' "$2" > "$tmp/$1/scripts/checks/a.sh"
    printf 'touch b.mark\n' > "$tmp/$1/scripts/checks/b.py"
    prc=0
    (cd "$tmp/$1" && PATH="$tmp/bin:$PATH" sh -c "set -eu; $lines") > /dev/null 2>&1 || prc=$?
}

probe a 'touch a.mark'
if [ "$prc" -ne 0 ] || [ ! -f "$tmp/a/a.mark" ] || [ ! -f "$tmp/a/b.mark" ]; then
    echo "fix-script-runs: $chk の scripts/checks/ を動かす行が、.sh か .py の台本を飛ばす形（終了 $prc。TC-112 (1)）" >&2
    bad=1
fi

probe b 'exit 3'
if [ "$prc" -eq 0 ]; then
    echo "fix-script-runs: $chk の scripts/checks/ を動かす行は、失敗した台本があるのに 0 で終わる（TC-112 (1)）" >&2
    bad=1
fi

# (2) 台本ごとのテスト
for c in scripts/checks/*; do
    [ -e "$c" ] || continue
    n=${c##*/}
    if ! grep -qF -- "scripts/checks/$n" test/sh/*.sh 2> /dev/null; then
        echo "fix-script-runs: $c を名前で挙げる test/sh/ のテストがない（TC-112 (2)）" >&2
        bad=1
    fi
done

# (3) retros の再発防止が挙げる名前
awk '
function scan(re,    rest) {
    rest = $0
    while (match(rest, re)) {
        print substr(rest, RSTART, RLENGTH) "\t" FNR
        rest = substr(rest, RSTART + RLENGTH)
    }
}
/^- \*\*再発防止/ { inr = 1; next }
/^- \*\*/ || /^## / { inr = 0 }
inr {
    scan("scripts/checks/[A-Za-z0-9_-]+\\.(sh|py)")
    scan("test/sh/test_TC_[0-9][0-9][0-9]_[A-Za-z0-9_]+\\.sh")
}' "$retros" > "$tmp/names"

tab=$(printf '\t')
while IFS="$tab" read -r p ln; do
    [ -n "$p" ] || continue
    if [ ! -f "$p" ]; then
        echo "fix-script-runs: $retros:$ln の再発防止が挙げる $p が木にない（TC-112 (3)）" >&2
        bad=1
    fi
done < "$tmp/names"

[ "$bad" -eq 0 ] || exit 1
echo "fix-script-runs: ok"
