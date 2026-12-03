#!/bin/sh
# このレポジトリの確認の入り口（SEC-056）。秘書の変更のジョブは、これが通らないとマージに進めない。
# ネットワークなしで動くこと。コードとテストが増えたら、ここから動かす。
set -eu
cd "$(dirname "$0")/.."

# テスト（test/ の下の *.test.ts）・コード（src/）・道具（prepare.sh・vitest.config.ts・package.json）があるか。
has_tests=0
if [ -d test ] && [ -n "$(find test -type f -name '*.test.ts' | head -n 1)" ]; then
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

# M1 のチケットの依存の順（YGO-127、reviews/0009 の R-084、gaps.md G-087、TC-081）。
# roadmap.md §4 の「### M1 の FR のチケット」の節の表の行（| YGO-NNN | FR | TC | 前に要るチケット |）だけを
# 読む（ほかの節の表、たとえば「M1 の土台のチケット」の 3 列目は使う TC で自分の TC ではないので読まない）。
# 行ごとに、そのチケットが「状態: done」か、TC の欄の自分の TC（「（」より前に書いた番号）のテストが test/ にあるなら、前に要る
# チケットはどれも .ai/tickets/ にあって 2 行目が「状態: done」であること。特定のチケットの名前には依らない（R-076）。
# .ai/tickets/ にチケットがあるのに表の行がないと、確かめる相手があるのに飛ばすことになるので止まる。
# チケットも表の行もないときだけ、この段を飛ばす。
dep_rows=""
if [ -e .ai/roadmap.md ]; then
    dep_rows=$(awk '/^#/ { in_fr = ($0 == "### M1 の FR のチケット"); next } in_fr && /^[|] YGO-[0-9][0-9][0-9] [|]/' .ai/roadmap.md)
fi
has_tickets=0
for tf in .ai/tickets/YGO-*.md; do
    if [ -e "$tf" ]; then
        has_tickets=1
        break
    fi
done
if [ -z "$dep_rows" ]; then
    if [ "$has_tickets" = 1 ]; then
        echo "依存の順（YGO-127）: .ai/tickets/ にチケットがあるのに、roadmap.md §4 の「M1 の FR のチケット」の節の表の行（| YGO-NNN | … |）がない" >&2
        exit 1
    fi
else
    # $1 のチケットのファイルがあり、2 行目が「状態: done」なら 0。
    ticket_done() {
        td_f=$(ls .ai/tickets/"$1"-*.md 2>/dev/null | head -n 1 || true)
        [ -n "$td_f" ] && [ "$(sed -n 2p "$td_f")" = '状態: done' ]
    }
    dep_bad=0
    while IFS= read -r row; do
        [ -n "$row" ] || continue
        dep_id=$(printf '%s\n' "$row" | cut -d'|' -f2 | tr -d ' ')
        dep_why=""
        if ticket_done "$dep_id"; then
            dep_why="状態: done"
        else
            for tc in $(printf '%s\n' "$row" | cut -d'|' -f4 | sed 's/（.*//' | grep -oE 'TC-[0-9]{3}' || true); do
                if [ -d test ] && [ -n "$(find test -type f -name "test_TC_${tc#TC-}_*" | head -n 1)" ]; then
                    dep_why="${tc} のテストがある"
                    break
                fi
            done
        fi
        [ -n "$dep_why" ] || continue
        for pre in $(printf '%s\n' "$row" | cut -d'|' -f5 | grep -oE 'YGO-[0-9]{3}' || true); do
            if [ -z "$(ls .ai/tickets/"$pre"-*.md 2>/dev/null | head -n 1 || true)" ]; then
                echo "依存の順（YGO-127）: ${dep_id}（${dep_why}）の前に要る ${pre} のチケットのファイルが .ai/tickets/ にない" >&2
                dep_bad=1
            elif ! ticket_done "$pre"; then
                echo "依存の順（YGO-127）: ${dep_id}（${dep_why}）の前に要る ${pre} が「状態: done」でない（G-087: 依存が done になってから実装する）" >&2
                dep_bad=1
            fi
        done
    done <<EOF
$dep_rows
EOF
    [ "$dep_bad" = 0 ] || exit 1
fi

# テストかコードがあり package.json がないときは、1 の段と 6 の段を飛ばさずに止まる
# （YGO-072、reviews/0004 の R-067）。どちらもないときは、この段では止めない。
if [ ! -e package.json ]; then
    if [ "$has_tests" = 1 ] || [ "$has_src" = 1 ]; then
        echo "package.json がないためテストを動かせない（YGO-072、R-067）: test/ の *.test.ts か src/ がある" >&2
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

test -s .ai/brief.md
test -s LICENSE
for f in .ai/*.md .ai/adr/*.md .ai/reviews/*.md; do
    [ -e "$f" ] || continue
    test -s "$f" || { echo "空の文書: $f" >&2; exit 1; }
done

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

# 6. Vitest を動かす（ADR-0009、.ai/environment.md §4.1 の 6）。ネットワークは使わない。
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

echo "check: ok"
