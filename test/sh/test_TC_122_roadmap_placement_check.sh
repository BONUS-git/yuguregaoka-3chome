#!/bin/sh
# TC-122（NFR-096、REQ-087、YGO-205、G-128）: scripts/checks/roadmap-placement.sh は、
# 受け入れ条件（B-NN・C-NN）の行がない木・§6 の依存の表に S3-1 の行がない木・§5 の段階の表に ID の行がない木・`- M<n>:` の行に FR がない木・
# mvp.md (b) の M ごとの表と食い違う木・mvp.md (b) の表に M の行がない木・features.md §2 と roadmap.md §2 の段階が食い違う木・
# 一覧に同じ機能が 2 回ある木・§9.1 以外に費用の見積もりの節がある木・進捗の状態の語だけのセルの表がある木・
# §4 の表に行がない M1 の実装のチケットがある木・roadmap.md がない木・チケットのディレクトリがない木で、名前を出して 0 以外で終わる。
# そろった木（§10 に「実装済み・未実装」を含む文のセルがある）と今のレポジトリでは通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。
# 結果は test-results/sh/test_TC_122_roadmap_placement_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_122_roadmap_placement_check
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
        cases="$cases    <testcase classname=\"$name\" name=\"$1\"><failure message=\"$2\"/></testcase>
"
        echo "FAIL: $1: $2" >&2
    fi
}

# 偽の roadmap.md・mvp.md・features.md。$1 木、$2 は変える所
# （なし・noC・noB・nodep3・nostage2・nofr2・mvpdiff・nomvp5・featdiff・dupf・est・prog）。
write_docs() {
    d="$tmp/$1"
    m="${2:-}"
    fence='```'
    c_row='| C-01 | 条件 | 確かめ方 |'
    b_row='| B-01 | 条件 | 確かめ方 |'
    dep3='| S3-1 F-04 | M3 | 偽 | — |'
    s2row='| S2-1 | F-03 | 偽 |'
    m2line='- M2: 住所録。FR-010, FR-011'
    mvp2='FR-010・FR-011'
    mvp5row='| M5 | 朝刊 | F-02 | FR-040・FR-041 | ADR-0006 |'
    f3stage='段階 2（FR-060 は段階 3）'
    s3row='| 段階 3 | F-03 の FR-060・F-04 | 偽 |'
    extra_head=''
    prog='| `status.md` | 実装済み・未実装・暫定対応を書く |'
    case "$m" in
        noC) c_row='' ;;
        noB) b_row='' ;;
        nodep3) dep3='' ;;
        nostage2) s2row='' ;;
        emptyfeat) s2row='| S2-1 |  | 偽 |' ;;
        nofr2) m2line='- M2: 住所録（FR なし）' ;;
        mvpdiff) mvp2='FR-010・FR-011・FR-005' ;;
        nomvp5) mvp5row='' ;;
        featdiff) f3stage='段階 3' ;;
        dupf) s3row='| 段階 3 | F-02・F-03 の FR-060・F-04 | 偽 |' ;;
        est) extra_head='### §5.1 画像の費用の見積もり' ;;
        prog) prog='| 機能 | 未実装 |' ;;
    esac

    cat > "$d/.ai/roadmap.md" <<EOF
# 開発ロードマップ

## §1 方針

1. 偽。

## §2 段階の一覧

| 段階 | 機能 | 位置づけ |
|------|------|----------|
| MVP（段階 1） | F-01・F-02 | 偽 |
| 段階 2 | F-03（FR-060 を除く） | 偽 |
$s3row
| このフェーズの範囲外 | F-05 | 偽 |

### 機能ごとの段階

| ID | 機能 | 段階 | 作る順 |
|----|------|------|--------|
| F-01 | 偽 | MVP | M1 |

## §3 段階どうしの依存

$fence mermaid
flowchart LR
    M0 --> M1
$fence

## §4 MVP（段階 1）

### 段階

| ID | マイルストーン | 含めるもの | 主な ADR・文書 |
|----|----------------|------------|----------------|
| M0 | 基盤 | 骨組み | ADR-0001 |
| M1 | 住所 | 住所のプール | ADR-0002 |
| M2 | 住所録 | 住所録と手紙 | ADR-0003 |
| M3 | 郵便受け | 配達 | ADR-0004 |
| M4 | 掲示板 | 投稿 | ADR-0005 |
| M5 | 朝刊 | 組版 | ADR-0006 |
| M6 | 退去 | 保持 | ADR-0007 |

### 今の M の範囲

- M0: 基盤（FR なし）
- M1: 住所・アカウント。FR-001, FR-002
$m2line
- M3: 郵便受け。FR-020, FR-021, FR-022
- M4: 掲示板。FR-030
- M5: 朝刊。FR-040, FR-041
- M6: 退去。FR-050
- M7: 偽（FR なし）

### 依存

| マイルストーン | 前に要るもの | 理由 |
|----------------|--------------|------|
| M0 | 環境 | 偽 |
| M1 | M0 | 偽 |
| M2 | M1 | 偽 |
| M3 | M2 | 偽 |
| M4 | M3 | 偽 |
| M5 | M4 | 偽 |
| M6 | M5 | 偽 |

### M1 の FR のチケット

| チケット | FR | TC | 前に要るチケット |
|----------|----|----|------------------|
| YGO-901 | FR-001 | TC-001 | — |

### 受け入れ条件

| # | 条件 | 確かめ方 |
|---|------|----------|
| A-01 | 条件 | 確かめ方 |

## §5 段階 2

### 段階

| ID | 機能 | 主な変更 |
|----|------|----------|
$s2row

### 依存

| 機能 | 前に要るもの | 始める前に書くもの | 関係する OQ |
|------|--------------|--------------------|-------------|
| S2-1 F-03 | M2 | 偽 | — |

### 受け入れ条件

| # | 条件 | 確かめ方 |
|---|------|----------|
$b_row

## §6 段階 3

### 段階

| ID | 機能 | 主な変更 |
|----|------|----------|
| S3-1 | F-04 | 偽 |

### 依存

| 機能 | 前に要るもの | 始める前に書くもの | 関係する OQ |
|------|--------------|--------------------|-------------|
$dep3

### 受け入れ条件

| # | 条件 | 確かめ方 |
|---|------|----------|
$c_row

$extra_head

## §9 デプロイ・環境・費用

### §9.1 外部 LLM の費用の見積もり

偽。

## §10 進捗の記録

| 文書 | 書くこと |
|------|----------|
$prog
EOF

    cat > "$d/.ai/mvp.md" <<EOF
# MVP の定義

## (a) 中心の体験

## (b) M1 の機能

| 機能 | F | FR |
|------|---|----|
| 偽 | F-01 | FR-001・FR-002 |

### MVP の M2〜M6

| M | 機能 | F | FR | ADR |
|---|------|---|----|-----|
| M2 | 住所録 | F-01 | $mvp2 | ADR-0003 |
| M3 | 郵便受け | F-02 | FR-020〜FR-022 | ADR-0004 |
| M3 | ブロック | F-02 | — | — |
| M4 | 掲示板 | F-02 | FR-030 | ADR-0005 |
$mvp5row
| M6 | 退去 | F-02 | FR-050 | ADR-0007 |

## (c) 入れない機能

| M9 | 偽 | F-09 | FR-999 | ADR-0009 |
EOF

    cat > "$d/.ai/features.md" <<EOF
# 機能一覧

## §1 方針

## §2 機能一覧

| ID | 機能 | 説明 | FR | NFR | 段階 | 区分 |
|----|------|------|----|-----|------|------|
| F-01 | 偽 | 偽 | FR-001 | NFR-001 | MVP | 共通 |
| F-02 | 偽 | 偽 | FR-010 | — | MVP | 共通 |
| F-03 | 偽 | 偽 | FR-060 | — | $f3stage | 共通 |
| F-04 | 偽 | 偽 | FR-061 | — | 段階 3 | 共通 |
| F-05 | 偽 | 偽 | FR-083 | — | このフェーズの範囲外 | — |

## §3 優先順位と理由

| F-09 | 偽 | 偽 | FR-999 | — | 段階 3 | 共通 |
EOF
}

# $1 木、$2 チケットの番号、$3 M、$4 種類
mk_ticket() {
    printf '%s\n' "# $2 偽のチケット" '状態: open' "M: $3" "種類: $4" > "$tmp/$1/.ai/tickets/$2-fake.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai/tickets"
    cp "$root/scripts/checks/roadmap-placement.sh" "$d/scripts/checks/roadmap-placement.sh"
    write_docs "$1" "${2:-}"
    mk_ticket "$1" YGO-901 M1 実装
    mk_ticket "$1" YGO-903 M1 文書
    mk_ticket "$1" YGO-904 M2 実装
    if [ "${2:-}" = "ticket" ]; then
        mk_ticket "$1" YGO-902 M1 実装
    fi
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/roadmap-placement.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
}

expect_fail() {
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
    grep -qF 'roadmap-placement: ok' "$tmp/$1.out" || f="${f:+$f / }roadmap-placement: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木（§10 に「実装済み・未実装」を含む文のセルがある）。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-122 そろった木で通り、何も書かない" "$f"

# 2. 受け入れ条件の行がない。
make_tree noC noC
run_tree noC
expect_fail noC '§6: 受け入れ条件の表に C-NN の行がない'
record "TC-122 C-NN の行がない木で失敗する" "$f"

make_tree noB noB
run_tree noB
expect_fail noB '§5: 受け入れ条件の表に B-NN の行がない'
record "TC-122 B-NN の行がない木で失敗する" "$f"

# 3. M の行・FR のない M。
make_tree nodep3 nodep3
run_tree nodep3
expect_fail nodep3 'S3-1: §6 の依存の表に行がない'
record "TC-122 依存の表に S3-1 の行がない木で失敗する" "$f"

make_tree nostage2 nostage2
run_tree nostage2
expect_fail nostage2 '§5: 段階の表に ID の行がない'
record "TC-122 §5 の段階の表に ID の行がない木で失敗する" "$f"

make_tree emptyfeat emptyfeat
run_tree emptyfeat
expect_fail emptyfeat 'S2-1: 段階の表の機能の列が空'
record "TC-122 段階の表の機能の列が空の木で失敗する" "$f"

make_tree nofr2 nofr2
run_tree nofr2
expect_fail nofr2 'M2: `- M2:` の行に FR がない'
record "TC-122 - M2: の行に FR がない木で失敗する" "$f"

# 4. mvp.md (b) の M ごとの表との食い違い。
make_tree mvpdiff mvpdiff
run_tree mvpdiff
expect_fail mvpdiff 'M2: mvp.md (b) の表にだけある FR-005'
record "TC-122 mvp.md (b) の M ごとの表と食い違う木で失敗する" "$f"

make_tree nomvp5 nomvp5
run_tree nomvp5
expect_fail nomvp5 'M5: roadmap.md に FR があるが mvp.md (b) の M ごとの表に M5 の行がない'
record "TC-122 mvp.md (b) の表に M5 の行がない木で失敗する" "$f"

# 5. features.md の段階と roadmap.md §2。
make_tree featdiff featdiff
run_tree featdiff
expect_fail featdiff 'F-03: features.md §2 の段階'
record "TC-122 features.md の段階と roadmap.md §2 が食い違う木で失敗する" "$f"

make_tree dupf dupf
run_tree dupf
expect_fail dupf 'F-02: roadmap.md §2 の一覧に 2 回ある'
record "TC-122 一覧に同じ機能が 2 回ある木で失敗する" "$f"

# 6. §9.1 の外に費用の見積もりの節。
make_tree est est
run_tree est
expect_fail est '費用の見積もりの見出しが 2 個ある' '§5.1 画像の費用の見積もり'
record "TC-122 §9.1 以外に費用の見積もりの節がある木で失敗する" "$f"

# 7. 進捗の表。
make_tree prog prog
run_tree prog
expect_fail prog '進捗の状態の語（未実装）'
record "TC-122 状態の語だけのセルの進捗の表がある木で失敗する" "$f"

# 8. §4 の表に行がない M1 の実装のチケット。
make_tree ticket ticket
run_tree ticket
expect_fail ticket 'YGO-902: M1 の実装のチケットが roadmap.md §4 の表の行にない'
record "TC-122 M1 の実装のチケットが §4 の表にない木で失敗する" "$f"

# 9. 入力がない（飛ばさない）。
make_tree no_roadmap
rm "$tmp/no_roadmap/.ai/roadmap.md"
run_tree no_roadmap
expect_fail no_roadmap 'roadmap.md'
record "TC-122 roadmap.md がない木で失敗する（飛ばさない）" "$f"

make_tree no_tickets
rm -rf "$tmp/no_tickets/.ai/tickets"
run_tree no_tickets
expect_fail no_tickets 'tickets'
record "TC-122 .ai/tickets/ がない木で失敗する（飛ばさない）" "$f"

# 10. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/roadmap-placement.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'roadmap-placement: ok' "$tmp/repo.out" || f="${f:+$f / }roadmap-placement: ok が出ない"
record "TC-122 今のレポジトリで台本が通る" "$f"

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
