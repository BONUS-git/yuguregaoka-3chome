#!/bin/sh
# TC-119（NFR-106、REQ-083、YGO-202、G-128）: scripts/checks/db-policy.sh は、§1・§2 の節がない・§2 に表の見出しがない・
# 関連 ADR の行がない・内部 ID の ADR がない・暗号化の ADR がない・ADR のファイルがない（範囲の中も）・番号でない値がある・
# db.md がない・囲みの中にだけ節と行がある木で、名前を出して 0 以外で終わる。そろった木と今のレポジトリでは通る。
# 一時ディレクトリに偽の木を作り、本物の台本を写して子のプロセスで動かす。ネットワークは使わない。
# 台本は何も書かない（木の cksum が前後で同じ）。
# 結果は test-results/sh/test_TC_119_db_policy_check.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_119_db_policy_check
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

# db.md の本文。$1 木、$2 を関連 ADR の行に、$3 を §2 の表の見出しの行にする（省略は標準）。
write_db() {
    {
        printf '%s\n' '# DB 設計' '' "${2:-- 関連 ADR: 0001〜0003, 0020}" '' '## §1 原則' '' '- 方針' '' '## §2 論理モデル' '' \
            "${3:-#### \`residents\` — 住民}" '' '| 列 | 型 |' '|---|---|' '' '## §3 次' ''
    } > "$tmp/$1/.ai/db.md"
}

make_tree() {
    d="$tmp/$1"
    mkdir -p "$d/scripts/checks" "$d/.ai/adr"
    cp "$root/scripts/checks/db-policy.sh" "$d/scripts/checks/db-policy.sh"
    write_db "$1"
    printf '%s\n' '# ADR-0001: 内部 ID' '状態: 採用' > "$d/.ai/adr/0001-a.md"
    printf '%s\n' '# ADR-0002: 別' '状態: 採用' > "$d/.ai/adr/0002-b.md"
    printf '%s\n' '# ADR-0003: 手紙を暗号化する' '状態: 採用' > "$d/.ai/adr/0003-c.md"
    printf '%s\n' '# ADR-0020: 別' '状態: 採用' > "$d/.ai/adr/0020-d.md"
}

run_tree() {
    rc=0
    sh "$tmp/$1/scripts/checks/db-policy.sh" > "$tmp/$1.out" 2> "$tmp/$1.err" || rc=$?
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
    grep -qF 'db-policy: ok' "$tmp/$1.out" || f="${f:+$f / }db-policy: ok が出ない"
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
record "TC-119 そろった木で通り、何も書かない" "$f"

# 2. §1 がない。
make_tree no_s1
printf '%s\n' '# DB' '- 関連 ADR: 0001〜0003' '## §2 論理モデル' '#### `a`' > "$tmp/no_s1/.ai/db.md"
run_tree no_s1
expect_fail no_s1 '§1 原則'
record "TC-119 §1 原則の節がない木で失敗する" "$f"

# 3. §2 がない。
make_tree no_s2
printf '%s\n' '# DB' '- 関連 ADR: 0001〜0003' '## §1 原則' > "$tmp/no_s2/.ai/db.md"
run_tree no_s2
expect_fail no_s2 '§2 論理モデル'
record "TC-119 §2 論理モデルの節がない木で失敗する" "$f"

# 4. §2 に表の見出しがない。
make_tree no_tbl
write_db no_tbl '' '表はない。'
run_tree no_tbl
expect_fail no_tbl '表の見出し'
record "TC-119 §2 に表の見出しがない木で失敗する" "$f"

# 5. 関連 ADR の行がない。
make_tree no_line
write_db no_line '関連はない。'
run_tree no_line
expect_fail no_line '関連 ADR の行'
record "TC-119 関連 ADR の行がない木で失敗する" "$f"

# 6. 内部 ID の ADR がない。
make_tree no_id
write_db no_id '- 関連 ADR: 0020'
printf '%s\n' '# ADR-0020: 手紙を暗号化する' > "$tmp/no_id/.ai/adr/0020-d.md"
run_tree no_id
expect_fail no_id '内部 ID の ADR'
record "TC-119 内部 ID の ADR を挙げない木で失敗する" "$f"

# 7. 暗号化の ADR がない。
make_tree no_enc
printf '%s\n' '# ADR-0003: 別' > "$tmp/no_enc/.ai/adr/0003-c.md"
run_tree no_enc
expect_fail no_enc '暗号化の ADR'
record "TC-119 暗号化の ADR がない木で失敗する" "$f"

# 8. 挙げた ADR のファイルがない。
make_tree no_adr
write_db no_adr '- 関連 ADR: 0001〜0003, 0020, 0099'
run_tree no_adr
expect_fail no_adr 'ADR のファイルがない' '0099'
record "TC-119 ADR のファイルがない木で失敗し、番号を出す" "$f"

# 9. 範囲の中のファイルがない。
make_tree no_mid
rm "$tmp/no_mid/.ai/adr/0002-b.md"
run_tree no_mid
expect_fail no_mid 'ADR のファイルがない' '0002'
record "TC-119 範囲の中の ADR のファイルがない木で失敗する" "$f"

# 10. 番号でない値。
make_tree bad_val
write_db bad_val '- 関連 ADR: 0001〜0003, abc, 0020'
run_tree bad_val
expect_fail bad_val 'abc'
record "TC-119 番号でない値がある木で失敗し、値を出す" "$f"

# 11. db.md がない（飛ばさない）。
make_tree no_file
rm "$tmp/no_file/.ai/db.md"
run_tree no_file
expect_fail no_file 'db.md'
record "TC-119 db.md がない木で失敗する（飛ばさない）" "$f"

# 12. 囲みの中にだけ節と行がある。
make_tree fenced
printf '%s\n' '# DB' '```' '- 関連 ADR: 0001〜0003, 0020' '## §1 原則' '## §2 論理モデル' '#### `a`' '```' > "$tmp/fenced/.ai/db.md"
run_tree fenced
expect_fail fenced '§1 原則' '関連 ADR の行'
record "TC-119 囲みの中にだけ節と関連 ADR の行がある木で失敗する" "$f"

# 13. 今のレポジトリ。
rc=0
sh "$root/scripts/checks/db-policy.sh" > "$tmp/repo.out" 2> "$tmp/repo.err" || rc=$?
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/repo.err")"
grep -qF 'db-policy: ok' "$tmp/repo.out" || f="${f:+$f / }db-policy: ok が出ない"
record "TC-119 今のレポジトリで台本が通る" "$f"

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
