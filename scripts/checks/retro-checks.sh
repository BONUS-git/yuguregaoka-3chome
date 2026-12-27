#!/bin/sh
# TC-114（NFR-100、REQ-075、YGO-197、G-127）: 再発防止の台本が動くことの確かめ。何も書かない。別のプロセスで動かす。
# .ai/retros.md の節のうち、気づけなかった理由に確かめの不足を書いた節が、台本か段の名前とテストを持つことを確かめる。
# 見分け方と数え方は次のとおり [assumed]。
# - 節: `## ` の見出しから次の `## ` まで。中の `###` も含める。
# - 確かめの不足の節: `- **気づけなかった理由**` の行から、次の `- **` か `#` の行の手前までに「確かめの不足」がある節。
#   すぐ後が「では」のもの（「ではない」「ではなく」）は数えない。1 つでも「では」が続かないものがあれば、その節に当たる
#   （1 行に両方あってもよい）。当たる節が 0 個なら通る。
# - 節が持つ確かめ: (a) があり、加えて (b) か (c) がある。
#   (a) `test/sh/test_TC_NNN_<題>.sh` を 1 つ以上挙げ、どれもファイルがあり、その TC の行（`| TC-NNN |`）が
#       .ai/tests/test-plan.md にある。
#   (b) 台本: `scripts/checks/<名前>.sh|.py` を挙げている。どれもファイルがあり、その名前が test-plan.md にあり、
#       scripts/check.sh に、コメントでない `for … in scripts/checks/*` の行がある（TC-112 (1) と同じ行）。
#   (c) 段: 台本を挙げていないときは、節に「の段」（「の段階」は数えない）があり、挙げたテストのどれかが
#       scripts/check.sh を名前に出している。
# 外れた節は、見出しと理由をすべて stderr に出してから 0 以外で終わる。
# 入力のファイル（retros.md・test-plan.md・check.sh）がない木と、`## ` があるのに「気づけなかった理由」の行が
# 1 つもない木も失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

retros=.ai/retros.md
plan=.ai/tests/test-plan.md
chk=scripts/check.sh

for f in "$retros" "$plan" "$chk"; do
    if [ ! -f "$f" ]; then
        echo "retro-checks: ファイルがない: $f" >&2
        exit 1
    fi
done

# 当たる節ごとに、S:<見出し>・T:<テスト>・P:<台本>・D:<段の語があるか 0|1>・E: を出す。最後に R:（理由の行の数）・N:（節の数）。
facts=$(awk '
function pos_count(s, key, neg,   r, p, rest, n) {
    n = 0; r = s
    while ((p = index(r, key)) > 0) {
        rest = substr(r, p + length(key))
        if (substr(rest, 1, length(neg)) != neg) n++
        r = rest
    }
    return n
}
function flush(   i) {
    if (open && hit) {
        print "S:" head
        for (i = 1; i <= nt; i++) print "T:" tl[i]
        for (i = 1; i <= np; i++) print "P:" pl[i]
        print "D:" dan
        print "E:"
    }
}
BEGIN { open = 0; nsec = 0; nreason = 0 }
/^## / {
    flush()
    open = 1; head = substr($0, 4); hit = 0; dan = 0; nt = 0; np = 0; inr = 0; nsec++
    split("", seent); split("", seenp)
    next
}
open {
    if ($0 ~ /^- \*\*気づけなかった理由\*\*/) { inr = 1; nreason++ }
    else if ($0 ~ /^- \*\*/ || $0 ~ /^#/) inr = 0
    else if (inr && pos_count($0, "確かめの不足", "では") > 0) hit = 1
    if (pos_count($0, "の段", "階") > 0) dan = 1
    s = $0
    while (match(s, /test\/sh\/test_TC_[0-9][0-9][0-9]_[A-Za-z0-9_]+\.sh/)) {
        tok = substr(s, RSTART, RLENGTH)
        if (!(tok in seent)) { seent[tok] = 1; tl[++nt] = tok }
        s = substr(s, RSTART + RLENGTH)
    }
    s = $0
    while (match(s, /scripts\/checks\/[A-Za-z0-9_-]+\.(sh|py)/)) {
        tok = substr(s, RSTART, RLENGTH)
        if (!(tok in seenp)) { seenp[tok] = 1; pl[++np] = tok }
        s = substr(s, RSTART + RLENGTH)
    }
}
END { flush(); print "R:" nreason; print "N:" nsec }
' "$retros")

runner=0
if grep -qE '^[^#]*for [A-Za-z_][A-Za-z_0-9]* in scripts/checks/\*' "$chk"; then
    runner=1
fi

nbad=0
head=""
tests=""
scripts=""
dan=0
nr=0
ns=0

bad() {
    echo "retro-checks: 節「${head}」: $1" >&2
    nbad=$((nbad + 1))
}

verify() {
    if [ -z "$tests" ]; then
        bad "test/sh/test_TC_NNN_<題>.sh のテストを書いていない"
    else
        for t in $tests; do
            [ -f "$t" ] || bad "テストのファイルがない: $t"
            tc=$(printf '%s\n' "$t" | sed -n 's|^test/sh/test_TC_\([0-9][0-9][0-9]\)_.*|TC-\1|p')
            grep -qE "^[|] $tc [|]" "$plan" || bad "$tc の行が ${plan} にない（${t}）"
        done
    fi
    if [ -n "$scripts" ]; then
        for s in $scripts; do
            [ -f "$s" ] || bad "台本のファイルがない: $s"
            grep -qF -- "$(basename "$s")" "$plan" || bad "台本の名前が $plan にない: $s"
        done
        [ "$runner" = 1 ] || bad "$chk に scripts/checks/ をすべて動かす行（for … in scripts/checks/*）がない"
    elif [ "$dan" != 1 ]; then
        bad "scripts/checks/ の台本も、check.sh の段（「の段」）も書いていない"
    else
        found=0
        for t in $tests; do
            if [ -f "$t" ] && grep -qF 'scripts/check.sh' "$t"; then
                found=1
            fi
        done
        [ "$found" = 1 ] || bad "挙げたテストが scripts/check.sh を名前に出していない（check.sh の段を確かめていない）"
    fi
    return 0
}

while IFS= read -r line; do
    case "$line" in
        S:*) head=${line#S:}; tests=""; scripts=""; dan=0 ;;
        T:*) tests="$tests ${line#T:}" ;;
        P:*) scripts="$scripts ${line#P:}" ;;
        D:*) dan=${line#D:} ;;
        E:*) verify ;;
        R:*) nr=${line#R:} ;;
        N:*) ns=${line#N:} ;;
    esac
done <<EOF
$facts
EOF

if [ "$ns" -gt 0 ] && [ "$nr" -eq 0 ]; then
    echo "retro-checks: $retros に ## の節があるのに「気づけなかった理由」の行が 1 つもない（節を数えられない）" >&2
    nbad=$((nbad + 1))
fi

if [ "$nbad" -gt 0 ]; then
    exit 1
fi
echo "retro-checks: ok"
