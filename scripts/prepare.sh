#!/bin/sh
# 依存の取り込み（ADR-0052 の D3・ADR-0110 の D3、.ai/environment.md §3.2 の 1）。
# npm の依存だけを、コミットしたロックファイルのとおりに入れる。OS の道具（PostgreSQL・tofu）は入れない。
# ロックファイルはここでは作らない（ADR-0110 の D3）。作るのは、マニフェストが変わった変更で、実装のあとの秘書（ADR-0110 の D1）:
#   npm install --package-lock-only --ignore-scripts --no-audit --no-fund
# できたファイルに絶対パス（"/ で始まる値）と https://registry.npmjs.org/ 以外の resolved がないことを確かめる。
# 作れなければ（ADR-0110 の D2）ロックファイルを手で書かず、その変更をマージに出さない。
set -eu
cd "$(dirname "$0")/.."

if [ ! -e package.json ]; then
    echo "prepare: package.json がないので入れる依存はない"
    exit 0
fi
if [ ! -e package-lock.json ]; then
    echo "prepare: package-lock.json がない。依存を変える変更の中でロックファイルを作ってコミットする（ADR-0110）" >&2
    exit 1
fi
command -v npm >/dev/null 2>&1 || {
    echo "prepare: npm がない。検証の環境に Node.js（package.json の engines.node の主版）を入れる" >&2
    exit 1
}
npm ci --no-audit --no-fund
