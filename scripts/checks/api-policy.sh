#!/bin/sh
# TC-120（NFR-107、REQ-084、YGO-203、G-128）: API 設計方針の共通の決まりの節・機能ごとの経路の節・エラーの表の確かめ。何も書かない。別のプロセスで動かす。
# 規則:
# (1) .ai/api.md に `## §1 原則`・`## §3 API の形`・`## §4 認証`・`## §5 エラーの形` で始まる行が 1 つずつあり、
#     `## §7 ` で始まる節の中に `### F-NN` の見出しが 1 つ以上ある。コードの囲み（```）の中は読まない。
# (2) §5 の中に、1 列目が `状態コード`・2 列目が `code` の表の見出しがあり、その後の行に、1 列目が 3 桁の状態コード・
#     2 列目に逆引用符で囲んだ code を含む行が 1 つ以上ある。表を見出しの文字列で見分けることは [assumed]。
# 入力（api.md）がなければ失敗にする（飛ばさない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

api=.ai/api.md

if [ ! -f "$api" ]; then
    echo "api-policy: ファイルがない: $api" >&2
    exit 1
fi

awk '
function bad(msg) { print "api-policy: " msg > "/dev/stderr"; nbad++ }
function trim(s) { gsub(/[ \t]/, "", s); return s }
BEGIN { nbad = 0; sec = 0; inhdr = 0; nf = 0; nrow = 0; hdr = 0; intbl = 0 }
/^```/ { fence = !fence; next }
fence { next }
/^## / {
    sec = 0; intbl = 0
    if (index($0, "## §1 原則") == 1) s1 = 1
    if (index($0, "## §3 API の形") == 1) s3 = 1
    if (index($0, "## §4 認証") == 1) s4 = 1
    if (index($0, "## §5 エラーの形") == 1) { s5 = 1; sec = 5 }
    if (index($0, "## §7 ") == 1) { s7 = 1; sec = 7 }
    next
}
sec == 7 && /^### F-[0-9][0-9]( |$)/ { nf++ }
sec == 5 {
    if ($0 !~ /^\|/) { intbl = 0; next }
    n = split($0, c, "|")
    if (!hdr) {
        if (trim(c[2]) == "状態コード" && trim(c[3]) == "code") { hdr = 1; intbl = 1 }
        next
    }
    if (!intbl) next
    if (trim(c[2]) ~ /^[1-5][0-9][0-9]$/ && c[3] ~ /`[a-z][a-z0-9_]*`/) nrow++
}
END {
    if (!s1) bad("節がない: §1 原則")
    if (!s3) bad("節がない: §3 API の形")
    if (!s4) bad("節がない: §4 認証")
    if (!s5) bad("節がない: §5 エラーの形")
    if (!s7) bad("節がない: §7 機能ごとの経路")
    else if (nf == 0) bad("§7 に機能の経路の見出し（### F-NN）がない")
    if (s5) {
        if (!hdr) bad("§5 エラーの形に状態コードと code の表がない")
        else if (nrow == 0) bad("§5 エラーの形の表に code の行がない")
    }
    if (nbad > 0) exit 1
}' "$api" || exit 1

echo "api-policy: ok"
