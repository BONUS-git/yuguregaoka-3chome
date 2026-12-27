#!/bin/sh
# TC-111（NFR-096、REQ-050、YGO-194、G-127）: scripts/checks/roadmap.sh は、どこにも入らない FR・`- M1:` の行にだけある FR・
# mvp.md (b) にだけある FR・§4 の表か依存の表に行がない M・A-NN がない・§8 に書かれていない要回答の OQ・§8 の行に止める M がない・
# requirements.md に行がない FR・`- M<n>:` の行がない・同じ M の行が 2 つ・入力のファイルがない木で、0 以外で終わる。
# 一時ディレクトリに偽の木（5 ファイル）を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の一覧と cksum が前後で同じ）。最後に今のレポジトリでも動かす。
# 結果は test-results/sh/test_TC_111_roadmap_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_111_roadmap_check
out_dir="$root/test-results/sh"
xml="$out_dir/$name.xml"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT INT TERM HUP

cases=""
failures=0
total=0

record() {
    total=$((total + 1))
    if [ -z "$2" ]; then
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"/>
"
    else
        failures=$((failures + 1))
        msg=$(printf '%s' "$2" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g; s/"/\&quot;/g')
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"><failure message=\"$msg\"/></testcase>
"
        echo "FAIL: $1: $2" >&2
    fi
}

# 木ごとの違い。write_tree が読む。reset_vars で既定（そろった木）に戻す。
reset_vars() {
    REQ_EXTRA=""        # requirements.md の末尾に足す行
    R_M1FR="FR-001, FR-002"   # roadmap.md の - M1: の行の FR
    R_M1LINE=1          # - M1: の行を書くか
    R_DUPM=0            # - M1: の行を 2 つ書くか
    R_TABLE_M1=1        # §4 の表に M1 の行を書くか
    R_DEP_M1=1          # 依存の表に M1 の行を書くか
    R_A=1               # A-NN の行を書くか
    R_S8="OQ-001 は要回答。止める M は M1。"   # §8 の本文
    MVP_FR="FR-001・FR-002"   # mvp.md (b) の表の FR の列
}

write_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai"
    cp "$root/scripts/checks/roadmap.sh" "$d/scripts/checks/roadmap.sh"

    {
        printf '%s\n' '## 3. 機能要件' '' \
            '| ID | 要求 | 区分 |' '|---|---|---|' \
            '| FR-001 | 例 | [explicit] |' \
            '| FR-002 | 例 | [inferred] |' \
            '| FR-003 | 例 | [assumed] |' \
            '| FR-005 | 例 | [assumed] |'
        if [ -n "$REQ_EXTRA" ]; then printf '%s\n' "$REQ_EXTRA"; fi
    } > "$d/.ai/requirements.md"

    printf '%s\n' \
        '## §1 方針' '' \
        '## §2 機能一覧' '' \
        '| ID | 機能 | 要約 | FR | 主な NFR | 段階 | 体験 |' \
        '|----|------|------|----|----------|------|------|' \
        '| F-01 | 例 | 要約 | FR-001, FR-002 | NFR-001 | MVP | 共通 |' \
        '| F-02 | 例 | 要約 | FR-003 | — | 段階 2 | 共通 |' \
        '' '## §7 FR 逆引き' '' \
        '| F-07 | FR-777 | MVP |' > "$d/.ai/features.md"

    {
        printf '%s\n' '## §2 段階の一覧' '' \
            '| 段階 | 機能 | 位置づけ |' \
            '|------|------|----------|' \
            '| MVP（段階 1） | F-01 | 例 |' \
            '| 段階 2 | F-02 | 例 |' '' \
            '## §4 MVP（段階 1）' '' '### 段階' '' \
            '| ID | マイルストーン | 含めるもの | 主な ADR・文書 |' \
            '|----|----------------|------------|----------------|' \
            '| M0 | 基盤 | 骨組み | ADR-0001 |'
        if [ "$R_TABLE_M1" = 1 ]; then printf '%s\n' '| M1 | 住所 | 登録 | ADR-0002 |'; fi
        printf '%s\n' '' '### 今の M の範囲' '' \
            'M0〜M6 の行を M の順に書く。今の M は M1。' '' \
            '- M0: 基盤（FR なし）'
        if [ "$R_M1LINE" = 1 ]; then printf '%s\n' "- M1: 住所。$R_M1FR"; fi
        if [ "$R_DUPM" = 1 ]; then printf '%s\n' "- M1: 住所。$R_M1FR"; fi
        printf '%s\n' '- M2: 例（FR なし。allocation.md から起こす）' '' \
            '### 依存' '' \
            '| マイルストーン | 前に要るもの | 理由 |' \
            '|----------------|--------------|------|' \
            '| M0 | 例 | 例 |'
        if [ "$R_DEP_M1" = 1 ]; then printf '%s\n' '| M1 | M0 | 例 |'; fi
        printf '%s\n' '' '### 受け入れ条件' '' '| # | 条件 | 確かめ方 |' '|---|------|----------|'
        if [ "$R_A" = 1 ]; then printf '%s\n' '| A-01 | 例 | 例 |'; fi
        printf '%s\n' '' '## §5 段階 2' '' 'F-02 を作る。' '' \
            '## §7 未確定・範囲外' '' \
            '| 項目 | 扱い | 動く条件 |' \
            '|------|------|----------|' \
            '| FR-005 例 | 決定 | 動く |' '' \
            '## §8 段階が依存する要回答の項目' '' "$R_S8"
    } > "$d/.ai/roadmap.md"

    printf '%s\n' \
        '## (a) 中心の体験' '' \
        '## (b) M1 の機能' '' \
        '| 機能 | F | FR | ADR |' \
        '|------|---|----|-----|' \
        "| 例 | F-01 | $MVP_FR | ADR-0001 |" '' \
        '## (c) 入れない機能' '' \
        '| 例 | FR-003 |' > "$d/.ai/mvp.md"

    printf '%s\n' \
        '## §2 全項目一覧' '' \
        '| ID | 分類 | 扱い | FR/NFR |' \
        '|----|------|------|--------|' \
        '| OQ-001 | 不足 | 要回答 | FR-001 |' \
        '| OQ-002 | 不足 | 決定 | FR-002 |' '' \
        '## §3 要回答' '' \
        '### OQ-001 — 例' '' \
        '- 止める M: M1' '' \
        '## §4 決定' '' \
        '### OQ-002 — 例' > "$d/.ai/open-questions.md"
}

# 木を作って台本を動かす: $1 木の名前
run_tree() {
    write_tree "$1"
    rc=0
    sh "$tmp/$1/scripts/checks/roadmap.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
    # $1: 木、$2 以降: stderr に出るはずの文字列
    t="$1"; shift
    f=""
    [ "$rc" -ne 0 ] || f="終了コードが 0"
    for s in "$@"; do
        grep -qF -- "$s" "$tmp/$t.err" || f="${f:+$f / }「$s」が出ない"
    done
}

expect_ok() {
    f=""
    [ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/$1.err")"
    grep -qF 'roadmap: ok' "$tmp/$1.out" || f="${f:+$f / }roadmap: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木（FR-003 は段階 2、FR-005 は §7 でだけ入る）。何も書かない。
reset_vars
write_tree good
before=$(snapshot good)
rc=0
sh "$tmp/good/scripts/checks/roadmap.sh" > "$tmp/good.out" 2> "$tmp/good.err" || rc=$?
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-111 そろった木で通り、何も書かない" "$f"

# 2. どこにも入らない FR。
reset_vars
REQ_EXTRA='| FR-006 | 例 | [assumed] |'
run_tree no_place
expect_fail no_place '入っていない FR' 'FR-006'
record "TC-111 どの M・段階・範囲の外にも入らない FR がある木で失敗し、番号を出す" "$f"

# 3. `- M1:` の行にだけある FR（mvp.md (b) にない）。
reset_vars
R_M1FR="FR-001, FR-002, FR-003"
run_tree only_road
expect_fail only_road 'にだけある（mvp.md (b) にない）' 'FR-003'
record "TC-111 - M1: の行にだけある FR がある木で失敗し、番号を出す" "$f"

# 4. mvp.md (b) にだけある FR。
reset_vars
MVP_FR="FR-001・FR-002・FR-003"
run_tree only_mvp
expect_fail only_mvp 'mvp.md (b) にだけある' 'FR-003'
record "TC-111 mvp.md (b) にだけある FR がある木で失敗し、番号を出す" "$f"

# 5. §4 の表に M1 の行がない。
reset_vars
R_TABLE_M1=0
run_tree no_table
expect_fail no_table '§4 の表に行がない' 'M1'
record "TC-111 §4 の表に M1 の行がない木で失敗し、M を出す" "$f"

# 6. 依存の表に M1 の行がない。
reset_vars
R_DEP_M1=0
run_tree no_dep
expect_fail no_dep '依存の表に行がない' 'M1'
record "TC-111 依存の表に M1 の行がない木で失敗し、M を出す" "$f"

# 7. A-NN の行がない。
reset_vars
R_A=0
run_tree no_a
expect_fail no_a 'A-NN'
record "TC-111 受け入れ条件（A-NN）の行がない木で失敗する" "$f"

# 8. 要回答の OQ が §8 にない。
reset_vars
R_S8='要回答の項目は今はない。'
run_tree no_s8
expect_fail no_s8 '§8 に書かれていない' 'OQ-001'
record "TC-111 要回答の OQ が §8 にない木で失敗し、OQ を出す" "$f"

# 9. §8 の OQ の行に止める M がない。
reset_vars
R_S8='OQ-001 は要回答。'
run_tree no_stop
expect_fail no_stop '止める M' 'OQ-001' 'M1'
record "TC-111 §8 の OQ の行に止める M がない木で失敗する" "$f"

# 10. `- M1:` の行の FR が requirements.md にない。
reset_vars
R_M1FR="FR-001, FR-002, FR-009"
run_tree no_row
expect_fail no_row 'requirements.md に行がない FR' 'FR-009'
record "TC-111 - M1: の行の FR が requirements.md にない木で失敗し、番号を出す" "$f"

# 11. `- M1:` の行がない。
reset_vars
R_M1LINE=0
run_tree no_mline
expect_fail no_mline '- M1:' 'の行がない'
record "TC-111 - M1: の行がない木で失敗する" "$f"

# 12. mvp.md がない（飛ばさない）。
reset_vars
write_tree no_mvp
rm "$tmp/no_mvp/.ai/mvp.md"
rc=0
sh "$tmp/no_mvp/scripts/checks/roadmap.sh" > "$tmp/no_mvp.out" 2> "$tmp/no_mvp.err" || rc=$?
expect_fail no_mvp 'mvp.md'
record "TC-111 mvp.md がない木で失敗する（飛ばさない）" "$f"

# 13. 同じ M の行が 2 つ。
reset_vars
R_DUPM=1
run_tree dup_m
expect_fail dup_m '同じ M の行が 2 つある' 'M1'
record "TC-111 同じ M の行が 2 つある木で失敗し、M を出す" "$f"

# 14. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/roadmap.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'roadmap: ok' "$tmp/repo.out" || f="${f:+$f / }roadmap: ok が出ない"
record "TC-111 今のレポジトリで台本が通る" "$f"

mkdir -p "$out_dir"
{
    echo '<?xml version="1.0" encoding="UTF-8"?>'
    echo "<testsuites tests=\"$total\" failures=\"$failures\">"
    echo "  <testsuite name=\"$name\" tests=\"$total\" failures=\"$failures\">"
    printf '%s' "$cases"
    echo '  </testsuite>'
    echo '</testsuites>'
} > "$xml"

echo "$name: $total 件、失敗 $failures 件"
[ "$failures" -eq 0 ]
