#!/bin/sh
# TC-128（ADR-0115 の D4・D5、YGO-214、G-140）: iOS の殻の雛形（app/ios/）と scripts/build.sh の形の確かめ。何も書かない。別のプロセスで動かす。
# (1) app/ios/ と scripts/build.sh のどちらか片方だけがある木は失敗（どちらもなければ通る。確かめる相手があるのに飛ばさない）
# (2) 要るファイルがそろっている
# (3) project.yml に CODE_SIGNING_ALLOWED: NO があり、署名の値（DEVELOPMENT_TEAM・CODE_SIGN_IDENTITY・PROVISIONING_PROFILE）が空
# (4) build.sh に CODE_SIGNING_ALLOWED=NO と -sdk iphonesimulator があり、署名の ID と配布の命令がない
# (5) app/ に署名の鍵・証明書・プロファイル（.mobileprovision・.cer・.p12）がない
# (6) Swift のファイルに http:// と https:// の文字列がない（外へ出る経路を殻に置かない）
# (7) .gitignore に、組み立ての出力 3 つがある
# 検索のパターンは、この台本自身に当たらないよう文字列を分けて組む。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

bad=0
ng() {
    echo "ios-shell: $1" >&2
    bad=1
}

have_dir=0
have_build=0
[ -d app/ios ] && have_dir=1
[ -f scripts/build.sh ] && have_build=1

if [ "$have_dir" -eq 0 ] && [ "$have_build" -eq 0 ]; then
    echo 'ios-shell: ok（殻はまだない）'
    exit 0
fi

# (1)
[ "$have_dir" -eq 1 ] || ng "scripts/build.sh があるのに app/ios/ がない"
[ "$have_build" -eq 1 ] || ng "app/ios/ があるのに scripts/build.sh がない"

# (2)
for f in app/ios/project.yml app/ios/App/Info.plist app/ios/App/AppDelegate.swift \
    app/ios/App/ShellViewController.swift app/ios/App/BundleSchemeHandler.swift; do
    [ -f "$f" ] || ng "要るファイルがない: $f"
done

# (3)
sign_a='DEVELOPMENT'
sign_b='_TEAM'
if [ -f app/ios/project.yml ]; then
    grep -qE '^[[:space:]]*CODE_SIGNING_ALLOWED: NO[[:space:]]*$' app/ios/project.yml \
        || ng "project.yml に CODE_SIGNING_ALLOWED: NO がない: app/ios/project.yml"
    vals=$(grep -E "(${sign_a}${sign_b}|CODE_SIGN_IDENTITY|PROVISIONING_PROFILE)[A-Z_]*:" app/ios/project.yml \
        | grep -vE ':[[:space:]]*(""|'"''"')?[[:space:]]*$' || true)
    if [ -n "$vals" ]; then
        ng "project.yml に署名の値がある: app/ios/project.yml: $vals"
    fi
fi

# (4)
if [ -f scripts/build.sh ]; then
    grep -qF 'CODE_SIGNING_ALLOWED=NO' scripts/build.sh || ng "build.sh に CODE_SIGNING_ALLOWED=NO がない: scripts/build.sh"
    grep -qF -e '-sdk iphonesimulator' scripts/build.sh || ng "build.sh に -sdk iphonesimulator がない: scripts/build.sh"
    dist_a='allowProvisioning'
    dist_b='exportArc'
    dist_c='alt'
    dist_d='notary'
    if grep -qE "CODE_SIGN_IDENTITY=[^ ]|${sign_a}${sign_b}|PROVISIONING_PROFILE|${dist_a}Updates|${dist_b}hive|${dist_c}ool|${dist_d}tool|xcodebuild.* archive" scripts/build.sh; then
        ng "build.sh に署名の ID か配布の命令がある: scripts/build.sh"
    fi
fi

# (5)
if [ -d app ]; then
    keys=$(find app \( -name '*.mobileprovision' -o -name '*.cer' -o -name '*.p12' \) -print 2> /dev/null || true)
    if [ -n "$keys" ]; then
        printf '%s\n' "$keys" | while IFS= read -r k; do
            echo "ios-shell: 署名の鍵・証明書・プロファイルがある: $k" >&2
        done
        bad=1
    fi
fi

# (6)
if [ -d app/ios ]; then
    p1='http'
    urls=$(grep -rnIE --include='*.swift' "${p1}s?://" app/ios 2> /dev/null || true)
    if [ -n "$urls" ]; then
        printf '%s\n' "$urls" | while IFS= read -r l; do
            echo "ios-shell: Swift に URL の文字列がある: $l" >&2
        done
        bad=1
    fi
fi

# (7)
for g in 'app/ios/App/public/' 'app/ios/*.xcodeproj/' 'app/ios/build/'; do
    if [ ! -f .gitignore ] || ! grep -qxF "$g" .gitignore; then
        ng ".gitignore に $g がない: .gitignore"
    fi
done

if [ "$bad" -ne 0 ]; then
    exit 1
fi
echo 'ios-shell: ok'
