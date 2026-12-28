#!/bin/sh
# TC-153（G-096、YGO-230、environment.md §4.1 の 3）: 型の検査（tsc --noEmit）。何も書かない。別のプロセスで動かす。
# (1) src/・test/ に *.ts・*.tsx（と、あれば vite.config.ts・vitest.config.ts）がなければ通る
# (2) あるのに node_modules/typescript がなければ失敗（先に sh scripts/prepare.sh。飛ばさない）
# (3) tsc --noEmit が 0 以外なら失敗。tsc の出力はそのまま出す
# 設定はこの台本の引数に持つ（tsconfig.json は置かない）。ネットワークを使わない。.js・.tsbuildinfo を書かない。
set -eu
cd "$(dirname "$0")/../.."

set --
# ファイル名は改行でだけ区切る（空白を含む名前でも 1 つの引数にする）。glob は展開しない。
nl='
'
old_ifs=$IFS
IFS=$nl
set -f
for d in src test; do
    if [ -d "$d" ]; then
        for f in $(find "$d" \( -name '*.ts' -o -name '*.tsx' \) -print 2> /dev/null | LC_ALL=C sort); do
            set -- "$@" "$f"
        done
    fi
done
set +f
IFS=$old_ifs
for f in vite.config.ts vitest.config.ts; do
    if [ -f "$f" ]; then
        set -- "$@" "$f"
    fi
done

if [ "$#" -eq 0 ]; then
    echo 'typecheck: ok（型を確かめるコードはまだない）'
    exit 0
fi

if [ ! -f node_modules/typescript/package.json ]; then
    echo 'typecheck: node_modules/typescript がない: 先に sh scripts/prepare.sh を動かす' >&2
    exit 1
fi

rc=0
npx --no-install tsc --ignoreConfig --noEmit --strict --skipLibCheck \
    --target ES2024 --lib ES2024,DOM,DOM.Iterable \
    --module ESNext --moduleResolution Bundler --jsx react-jsx \
    --types node,vite/client "$@" || rc=$?
if [ "$rc" -ne 0 ]; then
    echo "typecheck: 型の誤りがある（tsc の終了コード ${rc}。G-096）" >&2
    exit 1
fi
echo 'typecheck: ok'
