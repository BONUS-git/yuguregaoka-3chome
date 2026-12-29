#!/bin/sh
# このレポジトリの確認の入り口（SEC-056）。秘書の変更のジョブは、これが通らないとマージに進めない。
# ネットワークなしで動くこと。コードとテストが増えたら、ここから動かす。
set -eu
cd "$(dirname "$0")/.."

# roadmap.md §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表の行を、
# 「チケット<TAB>TC の列の最初の（より前<TAB>前に要るチケットの列」の形で出す（YGO-126。同じ表を読む段でも使う）。
roadmap_m1_rows() {
    awk -F'|' '
        /^### / { in_t = ($0 == "### M1 の土台のチケット" || $0 == "### M1 の FR のチケット"); next }
        in_t && /^\| YGO-[0-9][0-9][0-9] \|/ {
            id = $2; gsub(/ /, "", id)
            tc = $4; i = index(tc, "（"); if (i > 0) tc = substr(tc, 1, i - 1)
            printf "%s\t%s\t%s\n", id, tc, $5
        }' .ai/roadmap.md
}

# TC-NNN のテスト（test/test_TC_NNN_*・test/sh/test_TC_NNN_*）があるか。
tc_has_test() {
    n=${1#TC-}
    for p in test/test_TC_"$n"_* test/sh/test_TC_"$n"_*; do
        [ -e "$p" ] && return 0
    done
    return 1
}

# A. テストがそろったチケットが open のまま残っていないこと（YGO-126、R-083、TC-088）。
# 表の行の TC の列（最初の「（」より前。括弧の中はほかのチケットが受け持つ TC）の TC のテストがどれもあるのに、
# その行のチケットの 2 行目が「状態: open」なら失敗にする。チケットの名前には依らない（R-076）。
# 飛ばすことになる組み合わせ（テストがあるのに表がない・チケットのファイルがない・2 つある・2 行目が状態の行でない）も失敗にする。
if [ -d test ] && [ -n "$(find test -type f -name 'test_TC_[0-9][0-9][0-9]_*' | head -n 1)" ]; then
    if [ ! -e .ai/roadmap.md ] || ! grep -qxF '### M1 の土台のチケット' .ai/roadmap.md \
        || ! grep -qxF '### M1 の FR のチケット' .ai/roadmap.md; then
        echo "test/ に TC のテストがあるのに、.ai/roadmap.md §4 に「M1 の土台のチケット」と「M1 の FR のチケット」の表がない（YGO-126）" >&2
        exit 1
    fi
    rows=$(roadmap_m1_rows)
    [ -n "$rows" ] || {
        echo "test/ に TC のテストがあるのに、.ai/roadmap.md §4 の M1 の表にチケットの行がない（YGO-126）" >&2
        exit 1
    }
    tab=$(printf '\t')
    while IFS="$tab" read -r row_id row_tc row_pre; do
        row_tcs=$(printf '%s\n' "$row_tc" | grep -oE 'TC-[0-9]{3}' || true)
        [ -n "$row_tcs" ] || continue
        row_all=1
        for t in $row_tcs; do
            tc_has_test "$t" || { row_all=0; break; }
        done
        [ "$row_all" = 1 ] || continue
        row_files=""
        row_count=0
        for p in .ai/tickets/"$row_id"-*.md; do
            [ -e "$p" ] || continue
            row_files="$row_files $p"
            row_count=$((row_count + 1))
        done
        [ "$row_count" = 1 ] || {
            echo "$row_id の TC（$(echo $row_tcs)）のテストがあるのに、.ai/tickets/${row_id}-*.md が 1 つでない（${row_count} 個）（YGO-126）" >&2
            exit 1
        }
        row_file=${row_files# }
        row_st=$(sed -n '2p' "$row_file")
        case "$row_st" in
            '状態: open')
                echo "$row_id の TC（$(echo $row_tcs)）のテストがそろっているのに、$row_file が「状態: open」のまま（YGO-126、R-083）" >&2
                exit 1
                ;;
            '状態: '*) ;;
            *)
                echo "$row_file の 2 行目が状態の行（状態: …）でない（YGO-126）" >&2
                exit 1
                ;;
        esac
    done <<EOF
$rows
EOF
fi

# B. 同じ題のテストが TC の番号を変えて 2 つ残っていないこと（YGO-126、R-083、TC-089）。
# test_TC_NNN_<題> の <題>（.test.ts・.test.tsx・.sh を除いた名前）が同じファイルが 2 つ以上あれば失敗にする。
if [ -d test ]; then
    dup=$(find test -type f \( -name 'test_TC_[0-9][0-9][0-9]_*.test.ts' -o -name 'test_TC_[0-9][0-9][0-9]_*.test.tsx' \
        -o -name 'test_TC_[0-9][0-9][0-9]_*.sh' \) | sort | awk '
        {
            b = $0; sub(/.*\//, "", b); sub(/^test_TC_[0-9][0-9][0-9]_/, "", b)
            sub(/\.test\.tsx$/, "", b); sub(/\.test\.ts$/, "", b); sub(/\.sh$/, "", b)
            paths[b] = paths[b] " " $0; count[b]++
        }
        END { for (k in count) if (count[k] > 1) print k ":" paths[k] }')
    [ -z "$dup" ] || {
        echo "同じ題のテストが 2 つ以上ある（古い TC の番号の写しを消す。YGO-126、R-083）:" >&2
        printf '%s\n' "$dup" >&2
        exit 1
    }
fi

# C. テストのある TC を受け持つ行の前に要るチケットが open のまま入っていないこと（YGO-143、G-099、R-084、TC-087）。
# 表の行の TC の列（最初の「（」より前。括弧の中はほかのチケットが受け持つ TC）の TC のどれかのテストがあれば、
# その行の前に要るチケットの列の YGO-NNN のどれもが .ai/tickets/YGO-NNN-*.md の 2 行目で「状態: done」であること。
# 前に要るチケットの列が「—」の行は確かめない。チケットの名前には依らない（R-076）。
# 飛ばすことになる組み合わせ（前に要るチケットのファイルがない・2 つある・2 行目が状態の行でない）も失敗にする。
# 表がないときは A の段がすでに止めている。
if [ -d test ] && [ -n "$(find test -type f -name 'test_TC_[0-9][0-9][0-9]_*' | head -n 1)" ]; then
    tab=$(printf '\t')
    while IFS="$tab" read -r row_id row_tc row_pre; do
        row_tcs=$(printf '%s\n' "$row_tc" | grep -oE 'TC-[0-9]{3}' || true)
        [ -n "$row_tcs" ] || continue
        row_any=0
        for t in $row_tcs; do
            tc_has_test "$t" && { row_any=1; break; }
        done
        [ "$row_any" = 1 ] || continue
        pre_ids=$(printf '%s\n' "$row_pre" | grep -oE 'YGO-[0-9]{3}' || true)
        for pre in $pre_ids; do
            pre_files=""
            pre_count=0
            for p in .ai/tickets/"$pre"-*.md; do
                [ -e "$p" ] || continue
                pre_files="$pre_files $p"
                pre_count=$((pre_count + 1))
            done
            [ "$pre_count" = 1 ] || {
                echo "$row_id の TC（$(echo $row_tcs)）のテストがあるのに、前に要る ${pre} の .ai/tickets/${pre}-*.md が 1 つでない（${pre_count} 個）（YGO-143）" >&2
                exit 1
            }
            pre_file=${pre_files# }
            pre_st=$(sed -n '2p' "$pre_file")
            case "$pre_st" in
                '状態: done') ;;
                '状態: '*)
                    echo "$row_id の TC（$(echo $row_tcs)）のテストがあるのに、前に要る $pre が「${pre_st}」（${pre_file}。YGO-143、R-084）" >&2
                    exit 1
                    ;;
                *)
                    echo "$row_id の前に要る $pre_file の 2 行目が状態の行（状態: …）でない（YGO-143）" >&2
                    exit 1
                    ;;
            esac
        done
    done <<EOF
$(roadmap_m1_rows)
EOF
fi

# M1 の open のチケットに roadmap.md §4 の表の行があること（YGO-156、G-101、TC-098）。
# .ai/tickets/YGO-NNN-*.md のうち 2 行目が「状態: open」で 3 行目が「M: M1」のチケットの ID が、
# §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表のどちらかの行の最初の列になければ失敗にする。
# 2 行目が「状態: open」でないチケット・3 行目が「M: M1」でないチケットは読まない。チケットの名前には依らない（R-076）。
# 飛ばすことになる組み合わせ（M1 の open のチケットがあるのに roadmap.md・表の見出しがない・表に行がない）も失敗にする。
m1_open=""
for p in .ai/tickets/YGO-[0-9][0-9][0-9]-*.md; do
    [ -e "$p" ] || continue
    [ "$(sed -n '2p' "$p")" = '状態: open' ] || continue
    [ "$(sed -n '3p' "$p")" = 'M: M1' ] || continue
    m1_open="$m1_open $(basename "$p" | cut -c1-7)"
done
if [ -n "$m1_open" ]; then
    if [ ! -e .ai/roadmap.md ] || ! grep -qxF '### M1 の土台のチケット' .ai/roadmap.md \
        || ! grep -qxF '### M1 の FR のチケット' .ai/roadmap.md; then
        echo "M1 の open のチケット（$(echo $m1_open)）があるのに、.ai/roadmap.md §4 に「M1 の土台のチケット」と「M1 の FR のチケット」の表がない（YGO-156、G-101）" >&2
        exit 1
    fi
    m1_ids=$(roadmap_m1_rows | cut -f1)
    [ -n "$m1_ids" ] || {
        echo "M1 の open のチケット（$(echo $m1_open)）があるのに、.ai/roadmap.md §4 の M1 の表にチケットの行がない（YGO-156、G-101）" >&2
        exit 1
    }
    m1_missing=""
    for id in $m1_open; do
        printf '%s\n' "$m1_ids" | grep -qxF -- "$id" || m1_missing="$m1_missing $id"
    done
    [ -z "$m1_missing" ] || {
        echo "M1 の open のチケット（$(echo $m1_missing)）に .ai/roadmap.md §4 の M1 の表の行がない（行を置き、前に要るチケットの列を依存の節と同じにする。YGO-156、G-101）" >&2
        exit 1
    }
fi

# 標準入力の「N <ID>」（節）と「E <ID> <ID>」（前に要る関係）の行から、節のあいだの関係だけで、入る辺・出る辺のない節を
# 繰り返し除き、残った節（循環にかかる ID）を空白区切りの 1 行で出す（YGO-148 の D の段と YGO-166 の E の段で使う）。
cycle_nodes() {
    awk '
        $1 == "N" && $2 != "" { node[$2] = 1; next }
        $1 == "E" { ne++; ea[ne] = $2; eb[ne] = $3 }
        END {
            for (i = 1; i <= ne; i++) if (!(ea[i] in node) || !(eb[i] in node)) dead[i] = 1
            do {
                changed = 0
                for (n in node) { inn[n] = 0; outn[n] = 0 }
                for (i = 1; i <= ne; i++) if (!dead[i]) { outn[ea[i]]++; inn[eb[i]]++ }
                gone = ""
                for (n in node) if (inn[n] == 0 || outn[n] == 0) gone = gone " " n
                k = split(gone, g, " ")
                for (j = 1; j <= k; j++) {
                    delete node[g[j]]; changed = 1
                    for (i = 1; i <= ne; i++) if (ea[i] == g[j] || eb[i] == g[j]) dead[i] = 1
                }
            } while (changed)
            for (n in node) print n
        }' | sort | tr '\n' ' '
}

# D. チケットの依存の節が表の前に要るチケットの列と同じで、前に要る関係が循環しないこと（YGO-148、G-100、TC-091）。
# 表の行ごとに、その行のチケットの「## 依存」の節（次の「## 」の見出しまで）の「- 前に要るチケット」で始まる箇条
# （その行と、その下の字下げした行）の YGO-NNN（自分を除く）の集まりが、前に要るチケットの列の集まり（「—」なら空）と
# 同じであること。「待つもの」などほかの箇条と「## 前に要らない関係」の節は読まない。箇条がなければ空の集まり。
# 同じ箇条を前に要る関係として読み、表の行のチケットのあいだで循環すれば、循環するチケットの ID を出して止まる
# （循環を食い違いより先に出す）。チケットの名前には依らない（R-076）。飛ばすことになる組み合わせ（行のチケットの
# ファイルがない・2 つある・「## 依存」の節がない、表がないのに 3 行目が「M: M1」のチケットがある [assumed]）も失敗にする。
dep_ids() {
    # $1: チケットのファイル、$2: 自分の ID。前に要るチケットの箇条の YGO-NNN を 1 行に 1 つ、並べて出す。
    awk '
        /^## / { in_dep = ($0 == "## 依存"); in_item = 0; next }
        !in_dep { next }
        /^- / { in_item = ($0 ~ /^- 前に要るチケット/); if (in_item) print; next }
        in_item && /^[ \t]+[^ \t]/ { print; next }
        in_item && /^[ \t]*$/ { next }
        { in_item = 0 }
    ' "$1" | grep -oE 'YGO-[0-9]{3}' | grep -vxF -- "$2" | sort -u || true
}
if [ -e .ai/roadmap.md ] && grep -qxF '### M1 の土台のチケット' .ai/roadmap.md \
    && grep -qxF '### M1 の FR のチケット' .ai/roadmap.md; then
    tab=$(printf '\t')
    d_rows=$(roadmap_m1_rows)
    d_edges=""
    d_bad=""
    while IFS="$tab" read -r row_id row_tc row_pre; do
        [ -n "$row_id" ] || continue
        row_files=""
        row_count=0
        for p in .ai/tickets/"$row_id"-*.md; do
            [ -e "$p" ] || continue
            row_files="$row_files $p"
            row_count=$((row_count + 1))
        done
        [ "$row_count" = 1 ] || {
            echo "$row_id は roadmap.md §4 の M1 の表の行なのに、.ai/tickets/${row_id}-*.md が 1 つでない（${row_count} 個）（YGO-148、G-100）" >&2
            exit 1
        }
        row_file=${row_files# }
        grep -qxF '## 依存' "$row_file" || {
            echo "$row_file に「## 依存」の節がない（YGO-148、G-100）" >&2
            exit 1
        }
        sec=$(dep_ids "$row_file" "$row_id")
        col=$(printf '%s\n' "$row_pre" | grep -oE 'YGO-[0-9]{3}' | sort -u || true)
        for d in $sec; do
            d_edges="$d_edges$row_id $d
"
        done
        if [ "$sec" != "$col" ]; then
            only_sec=$(for d in $sec; do printf '%s\n' "$col" | grep -qxF -- "$d" || printf '%s ' "$d"; done)
            only_col=$(for d in $col; do printf '%s\n' "$sec" | grep -qxF -- "$d" || printf '%s ' "$d"; done)
            d_bad="$d_bad$row_id の依存の節の前に要るチケットが roadmap.md §4 の表の列と違う（節にだけある: ${only_sec:-なし}／列にだけある: ${only_col:-なし}。${row_file}。YGO-148、G-100）
"
        fi
    done <<EOF
$d_rows
EOF
    # 表の行のチケットのあいだの関係だけで循環を調べる。
    d_cycle=$( { printf '%s\n' "$d_rows" | cut -f1 | sed 's/^/N /'; printf '%s' "$d_edges" | sed 's/^/E /'; } | cycle_nodes)
    [ -z "$d_cycle" ] || {
        echo "チケットの依存の節の前に要るチケットが循環している: ${d_cycle}（YGO-148、G-100）" >&2
        exit 1
    }
    [ -z "$d_bad" ] || {
        printf '%s' "$d_bad" >&2
        exit 1
    }
else
    for p in .ai/tickets/YGO-[0-9][0-9][0-9]-*.md; do
        [ -e "$p" ] || continue
        if [ "$(sed -n '3p' "$p")" = 'M: M1' ]; then
            echo "$p は M1 のチケットなのに、.ai/roadmap.md §4 に「M1 の土台のチケット」と「M1 の FR のチケット」の表がない（YGO-148、G-100）" >&2
            exit 1
        fi
    done
fi

# E. open のチケットの依存にかかる節の前に要る関係が循環しないこと（YGO-166、R-098、TC-099）。
# D の段は表の行のチケットの「- 前に要るチケット」の箇条だけを読むので、ほかの箇条・ほかの節に書いた逆向きの ID
# （YGO-161 で解いた循環の形）は見つからない。この段は、2 行目が「状態: open」のすべてのチケット（M と表の行に依らない）の、
# 見出しに「依存」または「前に要」を含む「## 」の節（次の「## 」の見出しまで。「## 前に要らない関係」も含む）に書いた
# YGO-NNN（自分を除く）をすべて前に要る関係として読み、open のチケットのあいだで循環すれば、循環する ID を出して止まる。
# done のチケットは待たれる側で着手を待たないので読まない [assumed]。待つ側のチケットは、ID でなく役割の名前で書く
# （roadmap.md §4 の表の下の文）。チケットの名前には依らない（R-076）。
e_nodes=""
e_edges=""
for p in .ai/tickets/YGO-[0-9][0-9][0-9]-*.md; do
    [ -e "$p" ] || continue
    [ "$(sed -n '2p' "$p")" = '状態: open' ] || continue
    e_id=$(basename "$p" | cut -c1-7)
    e_nodes="${e_nodes}N $e_id
"
    for d in $(awk '
        /^## / { in_sec = (index($0, "依存") > 0 || index($0, "前に要") > 0); next }
        in_sec { print }
    ' "$p" | grep -oE 'YGO-[0-9]{3}' | grep -vxF -- "$e_id" | sort -u || true); do
        e_edges="${e_edges}E $e_id $d
"
    done
done
if [ -n "$e_nodes" ]; then
    e_cycle=$( { printf '%s' "$e_nodes"; printf '%s' "$e_edges"; } | cycle_nodes)
    [ -z "$e_cycle" ] || {
        echo "open のチケットの依存にかかる節（見出しに「依存」か「前に要」を含む節）の ID が循環している: ${e_cycle}（待つ側のチケットは ID でなく役割の名前で書く。YGO-166、R-098）" >&2
        exit 1
    }
fi

# テスト（test/ の下の *.test.ts と、C1 の部品のテストの *.test.tsx。YGO-131）・コード（src/）・
# 道具（prepare.sh・vitest.config.ts・package.json）があるか。
has_tests=0
if [ -d test ] && [ -n "$(find test -type f \( -name '*.test.ts' -o -name '*.test.tsx' \) | head -n 1)" ]; then
    has_tests=1
fi
has_src=0
if [ -d src ]; then
    has_src=1
fi
has_src_ts=0
if [ -d src ] && [ -n "$(find src -type f -name '*.ts' | head -n 1)" ]; then
    has_src_ts=1
fi
has_tools=0
if [ -e scripts/prepare.sh ] || [ -e vitest.config.ts ] || [ -e package.json ]; then
    has_tools=1
fi

# テストかコードがあり package.json がないときは、1 の段と 6 の段を飛ばさずに止まる
# （YGO-072、reviews/0004 の R-067）。どちらもないときは、この段では止めない。
if [ ! -e package.json ]; then
    if [ "$has_tests" = 1 ] || [ "$has_src" = 1 ]; then
        echo "package.json がないためテストを動かせない（YGO-072、R-067）: test/ の *.test.ts・*.test.tsx か src/ がある" >&2
        exit 1
    fi
    # migrations/*.sql があるのに package.json がないと、4・5 の段（使い捨ての PostgreSQL とひな型の DB）を
    # 飛ばすことになるので止まる（YGO-076、TC-067）。
    for m in migrations/*.sql; do
        [ -e "$m" ] || continue
        echo "package.json がないため migrations/*.sql を当てられない（YGO-076）" >&2
        exit 1
    done
fi

# 1. Node.js とロックファイルを確かめる（YGO-062、.ai/environment.md §4.1 の 1、ADR-0106）。
# package.json があるときだけ。node がない・主版が engines.node と違うときは、要る主版を出して止まる。
if [ -e package.json ]; then
    need=$(sed -n 's/.*"node"[[:space:]]*:[[:space:]]*"\([0-9][0-9]*\)\..*/\1/p' package.json | head -n 1)
    [ -n "$need" ] || { echo "package.json の engines.node に主版（例: \"26.x\"）がない" >&2; exit 1; }
    command -v node >/dev/null 2>&1 || {
        echo "node がない: 検証の環境に Node.js $need を入れる（package.json の engines.node）" >&2
        exit 1
    }
    have=$(node -p 'process.versions.node.split(".")[0]')
    [ "$have" = "$need" ] || {
        echo "node の主版が $have で engines.node の $need と違う: 検証の環境に Node.js $need を入れる" >&2
        exit 1
    }
    [ -e package-lock.json ] || {
        echo "package-lock.json がない: 依存を変える変更の中でロックファイルを作ってコミットする（ADR-0106）" >&2
        exit 1
    }
    # package.json の依存の名前がどれもロックファイルにあり、版に範囲の記号（^・~）がないこと。
    node -e '
const fs = require("fs");
const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
let bad = 0;
for (const [name, ver] of Object.entries(deps)) {
  if (!lock.packages || !lock.packages["node_modules/" + name]) {
    console.error("package.json の " + name + " が package-lock.json にない（依存を変えたらロックファイルも直す）");
    bad = 1;
  }
  if (/^[\^~]/.test(ver)) {
    console.error("package.json の " + name + " の版 " + ver + " に範囲の記号がある（版は固定する）");
    bad = 1;
  }
}
process.exit(bad);
'
    # PostgreSQL のサーバーの道具（initdb・pg_ctl・psql）があり、主版が .ai/environment.md §3.1 の
    # PostgreSQL の行の主版と同じであること（YGO-076、§4.1 の 1、TC-067）。なければ飛ばさずに止まる。
    pg_need=$(sed -n 's/^| PostgreSQL | サーバーの主版 \([0-9][0-9]*\).*/\1/p' .ai/environment.md 2>/dev/null | head -n 1)
    [ -n "$pg_need" ] || {
        echo ".ai/environment.md §3.1 の PostgreSQL の行（| PostgreSQL | サーバーの主版 N …）から要る主版を読めない" >&2
        exit 1
    }
    for tool in initdb pg_ctl psql; do
        command -v "$tool" >/dev/null 2>&1 || {
            echo "$tool がない: 検証の環境に PostgreSQL $pg_need のサーバーの道具を入れる（.ai/environment.md §3.1・§5.1）" >&2
            exit 1
        }
        pg_have=$("$tool" --version | sed -n 's/^.*(PostgreSQL)[[:space:]]*\([0-9][0-9]*\).*$/\1/p' | head -n 1)
        [ "$pg_have" = "$pg_need" ] || {
            echo "$tool の PostgreSQL の主版が ${pg_have:-不明} で、要る主版は ${pg_need}（.ai/environment.md §3.1）" >&2
            exit 1
        }
    done
fi

# 1 の段の続き: vite build の段（YGO-170、G-110、.ai/environment.md §4.1 の 1、TC-101）。
# 画面の入口（index.html）か vite.config.ts があるときだけ動き、ネットワークなしで組み立てられることを確かめる。
# 確かめる相手があるのに飛ばすことになる組み合わせ（package.json の scripts.build がない・node_modules/vite がない）は
# 失敗にする。出力はレポジトリの外の一時ディレクトリに書き、git status に出さない [assumed]。
# CLIENT_DEV_API_TARGET は空にして動かす（vite.config.ts は build でもこの値を確かめるので、手元の値で断られない）[assumed]。
if [ -e index.html ] || [ -e vite.config.ts ]; then
    if [ ! -e package.json ] || ! node -e '
const p = JSON.parse(require("fs").readFileSync("package.json", "utf8"));
process.exit(p && p.scripts && typeof p.scripts.build === "string" && p.scripts.build !== "" ? 0 : 1);
' 2>/dev/null; then
        echo "vite build の段: index.html か vite.config.ts があるのに package.json の scripts.build がない（YGO-170）" >&2
        exit 1
    fi
    [ -e node_modules/vite/package.json ] || {
        echo "vite build の段: node_modules/vite がない: 先に sh scripts/prepare.sh を動かす（YGO-170）" >&2
        exit 1
    }
    vite_out=$(mktemp -d)
    trap 'rm -rf "$vite_out"' EXIT INT TERM HUP
    if ! CLIENT_DEV_API_TARGET= npx --no-install vite build --outDir "$vite_out/dist" --emptyOutDir --logLevel warn; then
        echo "vite build の段: 組み立てが失敗した（npx --no-install vite build。YGO-170）" >&2
        exit 1
    fi
    rm -rf "$vite_out"
    trap - EXIT INT TERM HUP
    echo "check: vite build の段を通った"
fi

test -s .ai/brief.md
test -s LICENSE
for f in .ai/*.md .ai/adr/*.md .ai/reviews/*.md; do
    [ -e "$f" ] || continue
    test -s "$f" || { echo "空の文書: $f" >&2; exit 1; }
done

# M の行の段（YGO-179、R-110、retros.md 2026-12-12、TC-104）。.ai/tickets/YGO-NNN-*.md のうち 3 行目が「M:」で
# 始まるチケット（状態に依らない）の 3 行目が「M: M<n>」の形で、その M<n> が roadmap.md の「今の M の範囲」の
# 「- M<n>: 」の行にあること。roadmap にない M（M7 など）・形の違う行（「M: MVP の後」など）は、ID を出して失敗にする。
# 3 行目が「M:」で始まらない古いチケットは読まない [assumed]。飛ばすことになる組み合わせ（読むチケットがあるのに
# roadmap.md がない・「- M<n>: 」の行がない）も失敗にする。
m_tickets=""
for p in .ai/tickets/YGO-[0-9][0-9][0-9]-*.md; do
    [ -e "$p" ] || continue
    case "$(sed -n '3p' "$p")" in
        M:*) m_tickets="$m_tickets $p" ;;
    esac
done
if [ -n "$m_tickets" ]; then
    roadmap_ms=""
    [ -e .ai/roadmap.md ] && roadmap_ms=$(sed -n 's/^- \(M[0-9][0-9]*\): .*/\1/p' .ai/roadmap.md)
    [ -n "$roadmap_ms" ] || {
        echo "M の行の段: 3 行目が「M:」のチケットがあるのに、.ai/roadmap.md に今の M の範囲の「- M<n>: 」の行がない（YGO-179）" >&2
        exit 1
    }
    m_bad=""
    for p in $m_tickets; do
        m_val=$(sed -n '3s/^M: \(M[0-9][0-9]*\)$/\1/p' "$p")
        if [ -z "$m_val" ] || ! printf '%s\n' "$roadmap_ms" | grep -qxF -- "$m_val"; then
            m_bad="$m_bad $(basename "$p" | cut -c1-7)"
        fi
    done
    [ -z "$m_bad" ] || {
        echo "M の行の段: チケット（$(echo $m_bad)）の 3 行目が、.ai/roadmap.md の「- M<n>: 」の行にある M の「M: M<n>」でない（roadmap にない M を作らない。YGO-179、R-110）" >&2
        exit 1
    }
fi

# 今の M（M1）の FR（roadmap.md の「- M1: <名前>。FR-…」の行）と NFR-013 の正本の行に、
# 未決の書き方が残っていないこと（YGO-027、reviews/0002 の R-050、retros.md 2026-11-25）。
m_line=$(grep -E '^- M1: ' .ai/roadmap.md || true)
[ -n "$m_line" ] || { echo "roadmap.md に今の M の範囲の行（- M1: <名前>。FR-…）がない" >&2; exit 1; }
ids=$(printf '%s\n' "$m_line" | grep -oE 'FR-[0-9]{3}' || true)
[ -n "$ids" ] || { echo "roadmap.md の今の M の行（- M1: <名前>。FR-…）に FR がない" >&2; exit 1; }
for id in $ids NFR-013; do
    row=$(grep -E "^\| $id \|" .ai/requirements.md || true)
    [ -n "$row" ] || { echo "requirements.md に $id の行がない" >&2; exit 1; }
    case "$row" in
        *'秘書が ADR に記録して決定する'*|*'未確定（open-questions'*)
            echo "requirements.md の $id の行が未決のまま（今の M の FR は決めた中身と ADR で書く）" >&2
            exit 1
            ;;
    esac
done

# M1 の図に「未設計」の受け渡しが残っていないこと。シーケンス図の web と worker のあいだの
# 受け渡し（図に出るジョブ Jn）が、どれも async.md §2 のジョブの一覧の行にあること
# （YGO-051、reviews/0003 の R-060）。
for f in .ai/diagrams/m1-*.md; do
    [ -e "$f" ] || continue
    if grep -q '未設計' "$f"; then
        echo "$f に「未設計」が残っている（ジョブは async.md に設計して図から指す）" >&2
        exit 1
    fi
done
seq=.ai/diagrams/m1-registration-sequence.md
if [ -e "$seq" ]; then
    jobs=$(sed -n '/^```mermaid/,/^```/p' "$seq" | grep -oE 'J[0-9]+' | sort -u || true)
    for j in $jobs; do
        grep -qE "^\| $j \| " .ai/async.md || {
            echo "$seq に出る $j の行が async.md §2 のジョブの一覧にない" >&2
            exit 1
        }
    done
fi

# M1 の図のそれぞれに「- FR:」「- ADR:」「- 確かめた M: M1」の行と mermaid のブロックがあり、
# ADR の行はどれも状態が「採用」の ADR を指し、FR の行は roadmap.md の「- M1: <名前>。FR-…」の行にあること
# （YGO-060、条件 4）。
m1_fr=$(grep -E '^- M1: ' .ai/roadmap.md | grep -oE 'FR-[0-9]{3}' || true)
[ -n "$m1_fr" ] || { echo "roadmap.md に M1 の FR の行（- M1: <名前>。FR-…）がない" >&2; exit 1; }
for f in .ai/diagrams/m1-*.md; do
    [ -e "$f" ] || continue
    grep -qE '^- FR: FR-[0-9]{3}' "$f" || { echo "$f に「- FR: FR-NNN, …」の行がない" >&2; exit 1; }
    grep -qE '^- ADR: [0-9]{4}' "$f" || { echo "$f に「- ADR: NNNN, …」の行がない" >&2; exit 1; }
    grep -qxF -- '- 確かめた M: M1' "$f" || { echo "$f に「- 確かめた M: M1」の行がない" >&2; exit 1; }
    grep -qxF -- '```mermaid' "$f" || { echo "$f に mermaid のブロックがない" >&2; exit 1; }
    for n in $(grep -E '^- ADR: ' "$f" | grep -oE '[0-9]{4}' | sort -u); do
        af=$(ls .ai/adr/"$n"-*.md 2>/dev/null | head -n 1 || true)
        [ -n "$af" ] || { echo "$f が指す ADR-$n のファイルが .ai/adr/ にない" >&2; exit 1; }
        grep -qxF -- '- 状態: 採用' "$af" || {
            echo "$f が採用でない ADR-$n を指している（$af の状態の行を見て今の ADR に直す）" >&2
            exit 1
        }
    done
    for id in $(grep -E '^- FR: ' "$f" | grep -oE 'FR-[0-9]{3}' | sort -u); do
        printf '%s\n' "$m1_fr" | grep -qxF -- "$id" || {
            echo "$f の $id が roadmap.md §4 の M1 の FR にない" >&2
            exit 1
        }
    done
done

# 確かめ済みの mvp.md に古い参照が残っていないこと（YGO-053、reviews/0003 の R-062、gaps.md G-050）。
# mvp.md が指す ADR は、どれも状態が「採用」であること。
mvp=.ai/mvp.md
if [ -e "$mvp" ]; then
    adrs=$(grep -oE 'ADR-[0-9]{4}' "$mvp" | sort -u | sed 's/^ADR-//' || true)
    for n in $adrs; do
        af=$(ls .ai/adr/"$n"-*.md 2>/dev/null | head -n 1 || true)
        [ -n "$af" ] || { echo "$mvp が指す ADR-$n のファイルが .ai/adr/ にない" >&2; exit 1; }
        grep -qxF -- '- 状態: 採用' "$af" || {
            echo "$mvp が採用でない ADR-$n を指している（$af の状態の行を見て今の ADR に直す）" >&2
            exit 1
        }
    done
    # mvp.md で「持ち越し」と書いた行の OQ は、open-questions.md の表でも「持ち越し」であること。
    oqs=$(grep '持ち越し' "$mvp" | grep -oE 'OQ-[0-9]{3}' | sort -u || true)
    for q in $oqs; do
        grep -qE "^\| $q \|[^|]*\| 持ち越し \|" .ai/open-questions.md || {
            echo "$mvp は $q を持ち越しと書いているが、open-questions.md の表では持ち越しでない" >&2
            exit 1
        }
    done
fi

# 地図（INDEX.md）に .ai/ の下のすべてのファイルが載り、地図のパスがどれも実在すること（YGO-059、条件 6）。
# ADR の行の末尾の状態は、その ADR の 3 行目（- 状態: …）と同じであること。
idx=.ai/INDEX.md
if [ -e "$idx" ]; then
    for f in $(find .ai -type f ! -name '.*' | sort); do
        grep -qF -- "\`$f\`" "$idx" || { echo "$f が $idx に載っていない" >&2; exit 1; }
    done
    for p in $(grep -oE '`\.ai/[^` ]+`' "$idx" | tr -d '`' | sort -u); do
        [ -e "$p" ] || { echo "$idx の $p が実在しない（正しいパスに直すか消す）" >&2; exit 1; }
    done
    for af in .ai/adr/[0-9]*.md; do
        [ -e "$af" ] || continue
        st=$(sed -n '3s/^- 状態: //p' "$af")
        [ -n "$st" ] || { echo "$af の 3 行目が状態の行（- 状態: …）でない" >&2; exit 1; }
        grep -qxF -- "- \`$af\` — $st" "$idx" || {
            echo "$idx の $af の行の末尾が状態（${st}）と合っていない" >&2
            exit 1
        }
    done
fi

# テスト・コード・道具のどれかがあるなら、土台のファイルがすべてそろっていること
# （G-083、reviews/0005 の R-076）。チケットの名前に依らずに確かめる。
# test-results/junit.xml は Vitest が書くので、6 の段のあとで確かめる。
need_base=0
if [ "$has_tests" = 1 ] || [ "$has_src_ts" = 1 ] || [ "$has_tools" = 1 ]; then
    need_base=1
    for f in package.json package-lock.json scripts/prepare.sh vitest.config.ts src/app.ts test/setup.ts \
        test/test_TC_033_no_oauth_webauthn_routes.test.ts; do
        [ -e "$f" ] || {
            echo "$f がない: テスト・コード・道具があるときは土台のファイルがすべて要る（G-083、R-076）" >&2
            exit 1
        }
    done
fi
# prepare.sh は package.json があり package-lock.json がないとき、ロックファイルを作らずに
# 終了コード 1 で止まること（ADR-0106 の D3、YGO-078 の受け入れ確認 8）。一時ディレクトリに
# prepare.sh と package.json だけを置いて動かす。npm に届く前に止まるので、ネットワークは使わない。
if [ -e scripts/prepare.sh ]; then
    ptmp=$(mktemp -d)
    trap 'rm -rf "$ptmp"' EXIT INT TERM HUP
    mkdir "$ptmp/scripts"
    cp scripts/prepare.sh "$ptmp/scripts/prepare.sh"
    printf '{"name":"example-no-lockfile","private":true}\n' > "$ptmp/package.json"
    if sh "$ptmp/scripts/prepare.sh" > "$ptmp/out" 2>&1; then
        echo "scripts/prepare.sh が package-lock.json のないときに止まらない（ADR-0106 の D3）" >&2
        exit 1
    fi
    grep -qF 'package-lock.json がない' "$ptmp/out" || {
        echo "scripts/prepare.sh がロックファイルのないときに「package-lock.json がない」を出さない" >&2
        exit 1
    }
    [ ! -e "$ptmp/package-lock.json" ] || {
        echo "scripts/prepare.sh がロックファイルを作った（ADR-0106 の D3）" >&2
        exit 1
    }
    rm -rf "$ptmp"
    trap - EXIT INT TERM HUP
fi

# 4. 使い捨ての PostgreSQL を起こす（YGO-076、.ai/environment.md §4.1 の 4・§4.4、ADR-0068）。
# package.json があるときだけ。TCP では待ち受けず（listen_addresses=''）、Unix ソケットは一時ディレクトリの中。
# 片付け（pg_cleanup）は何度呼んでも同じに動き、成功・失敗・中断のどれでも止めて消す。止められない・消せないときは失敗する。
pg_dir=""
pg_cleanup() {
    [ -n "$pg_dir" ] || return 0
    if [ -e "$pg_dir/data/postmaster.pid" ] && pg_ctl -D "$pg_dir/data" status >/dev/null 2>&1; then
        pg_ctl -D "$pg_dir/data" -w -t 60 stop -m fast >/dev/null 2>&1 \
            || pg_ctl -D "$pg_dir/data" -w -t 60 stop -m immediate >/dev/null 2>&1 \
            || { echo "使い捨ての PostgreSQL を止められない: ${pg_dir}（ADR-0068、§4.4）" >&2; return 1; }
    fi
    rm -rf "$pg_dir" 2>/dev/null || true
    [ ! -e "$pg_dir" ] || { echo "使い捨ての PostgreSQL の一時ディレクトリを消せない: ${pg_dir}（ADR-0068、§4.4）" >&2; return 1; }
    pg_dir=""
}
pg_finish() {
    trap - EXIT HUP INT TERM
    pg_rc=$1
    if ! pg_cleanup; then
        [ "$pg_rc" -ne 0 ] || pg_rc=1
    fi
    exit "$pg_rc"
}
if [ -e package.json ]; then
    # 5 の段で node が pg-boss を読むので、依存が入っていることを先に確かめる（YGO-081）。
    [ -d node_modules ] || { echo "node_modules/ がない: 先に sh scripts/prepare.sh を動かす" >&2; exit 1; }
    trap 'pg_finish $?' EXIT
    trap 'pg_finish 129' HUP
    trap 'pg_finish 130' INT
    trap 'pg_finish 143' TERM
    # ソケットのパスが長すぎないよう、短い場所に作る [assumed]。
    pg_dir=$(mktemp -d /tmp/ygo-pg.XXXXXX)
    LC_ALL=C initdb -D "$pg_dir/data" -U postgres -A trust -E UTF8 --no-locale > "$pg_dir/initdb.log" 2>&1 || {
        cat "$pg_dir/initdb.log" >&2
        echo "initdb が失敗した（使い捨ての PostgreSQL、YGO-076）" >&2
        exit 1
    }
    {
        echo "listen_addresses=''"
        echo "unix_socket_directories='$pg_dir'"
        echo "port=5432"
    } >> "$pg_dir/data/postgresql.conf"
    # LC_ALL=C: 地域の設定が無効なまま起こすと、macOS では postmaster が起動の途中で止まる [assumed]。
    LC_ALL=C pg_ctl -D "$pg_dir/data" -l "$pg_dir/server.log" -w -t 60 start > /dev/null 2>&1 || {
        cat "$pg_dir/server.log" >&2 2>/dev/null || true
        echo "pg_ctl start が失敗した（使い捨ての PostgreSQL、YGO-076）" >&2
        exit 1
    }

    # 5. ひな型の DB（.ai/environment.md §4.1 の 5）: yuguregaoka_template に migrations/*.sql を名前の順に当てる。
    # テストの準備（test/setup.ts）がファイルごとに CREATE DATABASE ... TEMPLATE yuguregaoka_template で DB を作る。
    pg_psql() {
        psql -X -q -h "$pg_dir" -p 5432 -U postgres -v ON_ERROR_STOP=1 "$@"
    }
    pg_psql -d postgres -c 'CREATE DATABASE yuguregaoka_template'
    for m in migrations/*.sql; do
        [ -e "$m" ] || continue
        pg_psql -d yuguregaoka_template --single-transaction -f "$m" || {
            echo "$m をひな型の DB に当てられない（YGO-076）" >&2
            exit 1
        }
    done
    # pg-boss のスキーマ（pgboss）と M1 のキューをひな型の DB に入れる（YGO-081、.ai/async.md §5）。
    node scripts/queue-install.mjs "$pg_dir" yuguregaoka_template || {
        echo "pg-boss の表とキューをひな型の DB に入れられない（YGO-081）" >&2
        exit 1
    }
    # ひな型へ繋がれて複製が失敗しないよう、ひな型への接続を閉じる [assumed]。
    pg_psql -d postgres -c 'ALTER DATABASE yuguregaoka_template WITH ALLOW_CONNECTIONS false'
fi

# 6. Vitest を動かす（ADR-0115、.ai/environment.md §4.1 の 6）。ネットワークは使わない。
# 結果は test-results/junit.xml。skip・todo は通っていないと数え、名前に TC-NNN のないテストも失敗にする。
# テストに渡すのは、ソケットのディレクトリとひな型の DB の名前の 2 つだけ（export しない。.ai/environment.md §4.2）。
if [ -e package.json ]; then
    rm -rf test-results
    YGO_TEST_PG_SOCKET_DIR="$pg_dir" YGO_TEST_PG_TEMPLATE=yuguregaoka_template npx --no-install vitest run
    xml=test-results/junit.xml
    [ -s "$xml" ] || { echo "$xml ができていない（vitest.config.ts の junit の報告を見る）" >&2; exit 1; }
    grep -q '<testcase' "$xml" || { echo "$xml にテストが 1 つもない" >&2; exit 1; }
    if grep -q '<skipped' "$xml"; then
        echo "$xml に skip か todo のテストがある（通っていないと数える）" >&2
        exit 1
    fi
    nontc=$(grep -oE '<testcase[^>]*>' "$xml" | grep -vE ' name="[^"]*TC-[0-9]{3}' || true)
    [ -z "$nontc" ] || { echo "名前に TC-NNN のないテストがある: $nontc" >&2; exit 1; }
    # 使い捨ての PostgreSQL をここで片付ける。片付けが失敗したら check: ok を出さずに止まる（§4.4）。
    pg_cleanup || exit 1
    trap - EXIT HUP INT TERM
fi
# G-083 の段の続き: Vitest のあとで、その結果があること（R-076）。
if [ "$need_base" = 1 ]; then
    [ -s test-results/junit.xml ] || {
        echo "test-results/junit.xml がない: テスト・コード・道具があるときは Vitest の結果が要る（G-083、R-076）" >&2
        exit 1
    }
fi

# シェルのテスト（test/sh/test_TC_*.sh）を動かす（YGO-072）。ネットワークは使わない。
# 結果は test-results/sh/<名前>.xml の JUnit XML。testcase がない・名前に TC-NNN のない testcase があると失敗にする。
for t in test/sh/test_TC_*.sh; do
    [ -e "$t" ] || continue
    sh "$t" || { echo "$t が失敗した" >&2; exit 1; }
    sx=test-results/sh/$(basename "$t" .sh).xml
    [ -s "$sx" ] || { echo "$sx ができていない（$t の JUnit XML）" >&2; exit 1; }
    grep -q '<testcase' "$sx" || { echo "$sx にテストが 1 つもない" >&2; exit 1; }
    snontc=$(grep -oE '<testcase[^>]*>' "$sx" | grep -vE ' name="[^"]*TC-[0-9]{3}' || true)
    [ -z "$snontc" ] || { echo "$sx に名前に TC-NNN のないテストがある: $snontc" >&2; exit 1; }
done

# scripts/checks/ の点検の段（YGO-211、G-137、TC-124）。scripts/checks/ の .sh・.py を名前の順に 1 つずつ別のプロセスで動かす
# （source しない）。1 つでも 0 以外なら、そのファイル名を出して失敗にする。次の 2 行は、どちらも物理的に 1 行で書く
# （TC-124 が行ごと消す・飛ばす形に変えて確かめる）。1 行目が動かした数を数え、2 行目がファイルの数と合うことを確かめる
# ので、1 行目が消えた・飛ばす形になった木では失敗になる。
# [assumed] .sh でも .py でもないファイルは、飛ばさずに失敗にする。scripts/checks/ が空か、ないときは通す。
# . で始まるファイルは読まない（glob に載らない）。
checks_ran=0; for c in scripts/checks/*; do [ -e "$c" ] || continue; case "$c" in *.sh) sh "$c" ;; *.py) python3 "$c" ;; *) echo "scripts/checks/ の点検: $c は .sh でも .py でもない（動かせない。G-137）" >&2; false ;; esac || { echo "scripts/checks/ の点検が失敗した: ${c}（G-137）" >&2; exit 1; }; checks_ran=$((checks_ran + 1)); done
checks_n=0; for c in scripts/checks/*; do [ -e "$c" ] || continue; checks_n=$((checks_n + 1)); done; [ "${checks_ran:-0}" -eq "$checks_n" ] || { echo "scripts/checks/ の点検: ファイルが ${checks_n} 個あるのに、動かしたのは ${checks_ran:-0} 個（動かす行がない・飛ばす形。G-137）" >&2; exit 1; }

echo "check: ok"
