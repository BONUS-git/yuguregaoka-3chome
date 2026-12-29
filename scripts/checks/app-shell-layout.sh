#!/bin/sh
# TC-156（ADR-0115 の D5、YGO-215、G-140）: Android を足せる置き場の確かめ。何も書かない。別のプロセスで動かす。
# (1) app/ の外に、iOS に固有のファイル（.swift・.xcodeproj・Podfile・Info.plist など）がない。
#     app/ がなく外にだけある木も、飛ばさずに失敗にする（app/ も iOS のファイルもない木は通る）
# (2) src/ が app/ を読まない（'./' '../' '/app/' で始まる文字列を、ファイルの場所から解いて app/ に着くものを失敗にする）
# .git・node_modules・test-results・app は読まない（find が入らない）。
set -eu
cd "$(dirname "$0")/../.."
LC_ALL=C
export LC_ALL

bad=0
ng() {
    echo "app-shell-layout: $1" >&2
    bad=1
}

# (1)
found=
if ! found=$(find . \( -name .git -o -name node_modules -o -path ./test-results -o -path ./app \) -prune -o \
    \( -name '*.swift' -o -name '*.xcodeproj' -o -name '*.xcworkspace' -o -name '*.pbxproj' \
    -o -name '*.xcconfig' -o -name '*.xcscheme' -o -name '*.xcassets' -o -name '*.entitlements' \
    -o -name '*.storyboard' -o -name '*.xib' -o -name Podfile -o -name Podfile.lock -o -name Cartfile \
    -o -name Info.plist -o -name project.yml \) -print); then
    ng 'iOS に固有のファイルを探せなかった（読めないディレクトリがある）'
fi
if [ -n "$found" ]; then
    if [ -d app ]; then
        msg='iOS に固有のファイルが app/ の外にある'
    else
        msg='app/ がないのに、iOS に固有のファイルが外にある'
    fi
    printf '%s\n' "$found" | while IFS= read -r p; do
        echo "app-shell-layout: $msg: $p" >&2
    done
    bad=1
fi

# (2)
if [ -d src ]; then
    hits=
    if ! hits=$(find src -type f -exec awk '
        BEGIN { re = "[\047\"`](\\.\\.?/|/app/)[^\047\"`]*" }
        {
            line = $0
            while (match(line, re)) {
                s = substr(line, RSTART + 1, RLENGTH - 1)
                line = substr(line, RSTART + RLENGTH)
                hit = 0
                if (index(s, "/app/") == 1) {
                    hit = 1
                } else {
                    d = FILENAME
                    sub(/[^\/]*$/, "", d)
                    n = split(d s, parts, "/")
                    top = 0
                    for (i = 1; i <= n; i++) {
                        if (parts[i] == "" || parts[i] == ".") continue
                        if (parts[i] == "..") { if (top > 0) top--; continue }
                        top++
                        stack[top] = parts[i]
                    }
                    if (top > 0 && stack[1] == "app") hit = 1
                }
                if (hit) print FILENAME ": " s
            }
        }' {} +); then
        ng 'src/ を読めなかった（読めないファイルがあるか、awk が失敗した）'
    fi
    if [ -n "$hits" ]; then
        printf '%s\n' "$hits" | while IFS= read -r h; do
            echo "app-shell-layout: src/ が app/ を読んでいる: $h" >&2
        done
        bad=1
    fi
fi

if [ "$bad" -ne 0 ]; then
    exit 1
fi
echo 'app-shell-layout: ok'
