#!/bin/sh
# TC-118（NFR-105、REQ-082、YGO-201、G-128）: scripts/checks/architecture.sh は、表のない・表の見出しだけで行のない・
# ID が重なる・「動くプロセス」の列がない・割り当てが空の行がある・web か worker の割り当てがない・地図にない図がある・
# INDEX.md に図の節がない・図がない・architecture.md がない・囲みの中にだけ表がある木で、名前を出して 0 以外で終わる。
# そろった木と今のレポジトリでは通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。
# 結果は test-results/sh/test_TC_118_architecture_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_118_architecture_check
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

# architecture.md の本文。$1 木、$2 の行を表の見出しの行に、$3 を C3 の行に、$4 を C4 の行にする（省略は標準）。
write_arch() {
    {
        printf '%s\n' '# アーキテクチャ' '' '## §2 構成要素と責務' '' '### 動かす要素' ''
        printf '%s\n' "${2:-| ID | 要素 | 責務 | 動くプロセス | 関係 |}" '|----|------|------|------|------|' \
            '| C1 | クライアント | 画面 | ブラウザ | F-01 |' \
            '| C2 | web | API | web | F-01 |' \
            "${3:-| C3 | 共有部品 | 鍵 | web / worker | F-02 |}" \
            "${4:-| C4 | worker | ジョブ | worker | F-05 |}"
        printf '%s\n' '' '## §3 図' '' '```mermaid' '| C9 | 囲みの中 | x | web | y |' '```'
    } > "$tmp/$1/.ai/architecture.md"
}

write_index() {
    {
        printf '%s\n' '# 地図' '' '| 知りたいこと | 図 | 文書の節 |' '|---|---|---|' '| 例 | なし | x |' '' \
            '## 図（`.ai/diagrams/`）' '' '| ファイル | 種類 | 確かめた M |' '|---|---|---|' \
            '| `.ai/diagrams/a.md` | 図 | M1 |' \
            '| `.ai/diagrams/b.md` | 図 | M1 |' '' '## テスト' '' '- x'
    } > "$tmp/$1/.ai/INDEX.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai/diagrams"
    cp "$root/scripts/checks/architecture.sh" "$d/scripts/checks/architecture.sh"
    write_arch "$1"
    write_index "$1"
    printf '%s\n' '# a' > "$d/.ai/diagrams/a.md"
    printf '%s\n' '# b' > "$d/.ai/diagrams/b.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/architecture.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'architecture: ok' "$tmp/$1.out" || f="${f:+$f / }architecture: ok が出ない"
}

snapshot() {
    (cd "$tmp/$1" && find . -type f | sort | while IFS= read -r p; do cksum "$p"; done)
}

# 1. そろった木。何も書かない。
make_tree good
before=$(snapshot good)
run_tree good
after=$(snapshot good)
expect_ok good
[ "$before" = "$after" ] || f="${f:+$f / }木が書き換わった"
record "TC-118 そろった木で通り、何も書かない" "$f"

# 2. 表がない。
make_tree no_table
printf '%s\n' '# アーキテクチャ' '' '表はない。' > "$tmp/no_table/.ai/architecture.md"
run_tree no_table
expect_fail no_table '表の見出しの行'
record "TC-118 コンポーネントの表がない木で失敗する" "$f"

# 3. 見出しだけで行がない。
make_tree no_rows
printf '%s\n' '| ID | 要素 | 責務 | 動くプロセス | 関係 |' '|----|------|------|------|------|' \
    > "$tmp/no_rows/.ai/architecture.md"
run_tree no_rows
expect_fail no_rows 'C<n> の行がない'
record "TC-118 表に行がない木で失敗する" "$f"

# 4. 同じ ID が 2 回。
make_tree dup_id
write_arch dup_id '' '| C2 | 重なり | 鍵 | web | F-02 |'
run_tree dup_id
expect_fail dup_id '重なる' 'C2'
record "TC-118 ID が重なる木で失敗し、ID を出す" "$f"

# 5. 「動くプロセス」の列がない。
make_tree no_col
write_arch no_col '| ID | 要素 | 責務 | 置き場 | 関係 |'
run_tree no_col
expect_fail no_col '動くプロセス'
record "TC-118 動くプロセスの列がない木で失敗する" "$f"

# 6. 割り当てが空の行。
make_tree empty_cell
write_arch empty_cell '' '| C3 | 共有部品 | 鍵 |  | F-02 |'
run_tree empty_cell
expect_fail empty_cell '空' 'C3'
record "TC-118 割り当てが空の行がある木で失敗し、ID を出す" "$f"

# 7. worker の割り当てがない。
make_tree no_worker
write_arch no_worker '' '| C3 | 共有部品 | 鍵 | web | F-02 |' '| C4 | 別 | ジョブ | web | F-05 |'
run_tree no_worker
expect_fail no_worker 'worker'
record "TC-118 worker の割り当てがない木で失敗する" "$f"

# 7b. web の割り当てがない。
make_tree no_web
printf '%s\n' '| ID | 要素 | 責務 | 動くプロセス | 関係 |' '|----|------|------|------|------|' \
    '| C1 | クライアント | 画面 | ブラウザ | F-01 |' \
    '| C2 | 別 | API | worker | F-01 |' \
    '| C4 | worker | ジョブ | worker | F-05 |' > "$tmp/no_web/.ai/architecture.md"
run_tree no_web
expect_fail no_web 'web の割り当てがない'
record "TC-118 web の割り当てがない木で失敗する" "$f"

# 8. 地図にない図。
make_tree extra
printf '%s\n' '# extra' > "$tmp/extra/.ai/diagrams/extra.md"
run_tree extra
expect_fail extra '地図にない図' 'extra.md'
record "TC-118 地図にない図がある木で失敗し、ファイル名を出す" "$f"

# 9. INDEX.md に図の節がない。
make_tree no_sec
printf '%s\n' '# 地図' '' '| `.ai/diagrams/a.md` | 図 | M1 |' '| `.ai/diagrams/b.md` | 図 | M1 |' > "$tmp/no_sec/.ai/INDEX.md"
run_tree no_sec
expect_fail no_sec '節がない'
record "TC-118 INDEX.md に図の節がない木で失敗する" "$f"

# 10. 図がない。
make_tree no_diagrams
rm "$tmp/no_diagrams/.ai/diagrams/a.md" "$tmp/no_diagrams/.ai/diagrams/b.md"
run_tree no_diagrams
expect_fail no_diagrams '図がない'
record "TC-118 図がない木で失敗する" "$f"

# 11. architecture.md がない（飛ばさない）。
make_tree no_file
rm "$tmp/no_file/.ai/architecture.md"
run_tree no_file
expect_fail no_file 'architecture.md'
record "TC-118 architecture.md がない木で失敗する（飛ばさない）" "$f"

# 12. 囲みの中にだけ表がある。
make_tree fenced
printf '%s\n' '# アーキテクチャ' '' '```' '| ID | 要素 | 責務 | 動くプロセス | 関係 |' '| C1 | x | y | web | z |' '| C2 | x | y | worker | z |' '```' \
    > "$tmp/fenced/.ai/architecture.md"
run_tree fenced
expect_fail fenced '表の見出しの行'
record "TC-118 囲みの中にだけ表がある木で失敗する" "$f"

# 13. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/architecture.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'architecture: ok' "$tmp/repo.out" || f="${f:+$f / }architecture: ok が出ない"
record "TC-118 今のレポジトリで台本が通る" "$f"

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
