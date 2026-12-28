#!/bin/sh
# TC-127（ADR-0115 の D4・D5、YGO-214、G-140）: scripts/build.sh は署名なしのビルドの台本で、
# xcodebuild がない・主版が足りない・読めないときは「マスターの用意が要る」を出して 0 以外で終わり（黙って飛ばさない）、
# xcodegen がなければ brew で入れ（brew もなければ失敗）、xcodebuild に CODE_SIGNING_ALLOWED=NO と -sdk iphonesimulator を渡す。
# 本物の build.sh を一時ディレクトリの木に写し、PATH を偽の道具と必要な道具の symlink だけにして動かす
# （/usr/bin を入れない: macOS の /usr/bin/xcodebuild の shim を拾わないため）。本物の Xcode・npm・ネットワークは使わない。
# 結果は test-results/sh/test_TC_127_build_sh_unsigned.xml（JUnit XML）。
set -eu
cd "$(dirname "$0")/../.."

root=$(pwd)
name=test_TC_127_build_sh_unsigned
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

sh_bin=$(command -v sh)
FAKE_XCODE_MAJOR=26
FAKE_XCODEBUILD_RC=0

# 偽の道具の置き場（case ごとの bin に必要なものを置く）
mkdir -p "$tmp/fake"
cat > "$tmp/fake/npm" <<'EOF'
#!/bin/sh
echo "npm $*" >> "$TREE/calls.log"
mkdir -p "$TREE/dist/assets"
echo '<!doctype html><title>夕暮ヶ丘三丁目</title>' > "$TREE/dist/index.html"
EOF
cat > "$tmp/fake/xcodebuild" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "-version" ]; then
    printf 'Xcode %s\nBuild version 0A0000\n' "${FAKE_XCODE_MAJOR:-26}.0"
    exit 0
fi
echo "xcodebuild $*" >> "$TREE/calls.log"
exit "${FAKE_XCODEBUILD_RC:-0}"
EOF
cat > "$tmp/fake/xcodegen" <<'EOF'
#!/bin/sh
if [ "${1:-}" = "--version" ]; then
    echo "Version: 2.42.0"
    exit 0
fi
echo "xcodegen $*" >> "$TREE/calls.log"
EOF
cat > "$tmp/fake/brew" <<'EOF'
#!/bin/sh
echo "brew $*" >> "$TREE/calls.log"
if [ "${1:-}" = "install" ] && [ "${2:-}" = "xcodegen" ]; then
    cp "$FAKE_SRC/xcodegen" "$FAKE_BIN/xcodegen"
fi
EOF
chmod +x "$tmp/fake/"*

# make_case <名前> <偽の道具の並び>: 木と bin を作る
make_case() {
    c="$1"
    shift
    mkdir -p "$tmp/$c/tree/scripts" "$tmp/$c/tree/app/ios" "$tmp/$c/tree/node_modules/vite" "$tmp/$c/bin"
    cp "$root/scripts/build.sh" "$tmp/$c/tree/scripts/build.sh"
    printf 'echo prepare >> "$TREE/calls.log"\n' > "$tmp/$c/tree/scripts/prepare.sh"
    printf 'name: App\n' > "$tmp/$c/tree/app/ios/project.yml"
    for t in sed head dirname cp rm mkdir cat tr; do
        p=$(command -v "$t")
        ln -s "$p" "$tmp/$c/bin/$t"
    done
    ln -s "$sh_bin" "$tmp/$c/bin/sh"
    for f in "$@"; do
        cp "$tmp/fake/$f" "$tmp/$c/bin/$f"
    done
}

run_case() {
    c="$1"
    rc=0
    : > "$tmp/$c/tree/calls.log"
    TREE="$tmp/$c/tree" FAKE_SRC="$tmp/fake" FAKE_BIN="$tmp/$c/bin" \
        FAKE_XCODE_MAJOR="${FAKE_XCODE_MAJOR:-26}" FAKE_XCODEBUILD_RC="${FAKE_XCODEBUILD_RC:-0}" \
        PATH="$tmp/$c/bin" "$sh_bin" "$tmp/$c/tree/scripts/build.sh" > "$tmp/$c/out" 2> "$tmp/$c/err" || rc=$?
}

calls() { cat "$tmp/$1/tree/calls.log"; }

# 1. xcodebuild がない
make_case no_xcode npm xcodegen brew
run_case no_xcode
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF 'マスターの用意が要る' "$tmp/no_xcode/err" || f="${f:+$f / }「マスターの用意が要る」が出ない"
[ ! -s "$tmp/no_xcode/tree/calls.log" ] || f="${f:+$f / }Xcode の確かめより前に道具が呼ばれた: $(calls no_xcode)"
! grep -qF 'build: ok' "$tmp/no_xcode/out" || f="${f:+$f / }build: ok が出ている"
record "TC-127 xcodebuild がないとき、マスターの用意が要ると出して 0 以外で終わる（npm も呼ばない）" "$f"

# 2. Xcode の主版が足りない
make_case old_xcode npm xcodegen brew xcodebuild
FAKE_XCODE_MAJOR=25
run_case old_xcode
FAKE_XCODE_MAJOR=26
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF 'マスターの用意が要る' "$tmp/old_xcode/err" || f="${f:+$f / }「マスターの用意が要る」が出ない"
! grep -qF 'xcodebuild ' "$tmp/old_xcode/tree/calls.log" || f="${f:+$f / }ビルドまで進んだ"
record "TC-127 Xcode の主版が 26 より小さいとき、0 以外で終わる" "$f"

# 3. 道具がすべてそろう
make_case happy npm xcodegen brew xcodebuild
run_case happy
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/happy/err")"
grep -qF 'build: ok' "$tmp/happy/out" || f="${f:+$f / }build: ok が出ない"
[ -f "$tmp/happy/tree/app/ios/App/public/index.html" ] || f="${f:+$f / }public/index.html ができていない"
grep -F 'xcodebuild ' "$tmp/happy/tree/calls.log" | grep -qF 'CODE_SIGNING_ALLOWED=NO' || f="${f:+$f / }xcodebuild に CODE_SIGNING_ALLOWED=NO が渡っていない"
grep -F 'xcodebuild ' "$tmp/happy/tree/calls.log" | grep -qF -- '-sdk iphonesimulator' || f="${f:+$f / }xcodebuild に -sdk iphonesimulator が渡っていない"
grep -F 'xcodegen ' "$tmp/happy/tree/calls.log" | grep -qF 'generate' || f="${f:+$f / }xcodegen generate が呼ばれていない"
! grep -qF 'brew' "$tmp/happy/tree/calls.log" || f="${f:+$f / }入っている xcodegen のために brew が呼ばれた"
! grep -qF 'prepare' "$tmp/happy/tree/calls.log" || f="${f:+$f / }入っている node_modules のために prepare.sh が呼ばれた"
record "TC-127 道具がそろうと 0 で終わり、public/index.html ができ、xcodebuild に署名なしとシミュレータの引数が渡る" "$f"

# 4. xcodebuild の build が失敗
make_case build_fail npm xcodegen brew xcodebuild
FAKE_XCODEBUILD_RC=1
run_case build_fail
FAKE_XCODEBUILD_RC=0
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
! grep -qF 'build: ok' "$tmp/build_fail/out" || f="${f:+$f / }build: ok が出ている"
record "TC-127 xcodebuild の build が 1 を返すと、0 以外で終わる" "$f"

# 5. xcodegen がなく brew がある
make_case brew_ok npm brew xcodebuild
run_case brew_ok
f=""
[ "$rc" -eq 0 ] || f="終了コードが $rc: $(cat "$tmp/brew_ok/err")"
grep -qF 'brew install xcodegen' "$tmp/brew_ok/tree/calls.log" || f="${f:+$f / }brew install xcodegen が呼ばれていない"
record "TC-127 xcodegen がなく brew があるとき、brew install xcodegen を呼んで進む" "$f"

# 6. xcodegen も brew もない
make_case no_brew npm xcodebuild
run_case no_brew
f=""
[ "$rc" -ne 0 ] || f="終了コードが 0"
grep -qF 'マスターの用意が要る' "$tmp/no_brew/err" || f="${f:+$f / }「マスターの用意が要る」が出ない"
record "TC-127 xcodegen も brew もないとき、0 以外で終わる" "$f"

# 7. 本物の build.sh の中身: 署名なしの引数があり、署名の ID・配布の命令がない
f=""
grep -qF 'CODE_SIGNING_ALLOWED=NO' "$root/scripts/build.sh" || f="CODE_SIGNING_ALLOWED=NO がない"
if grep -qE 'CODE_SIGN_IDENTITY=[^ ]|DEVELOPMENT_TEAM|PROVISIONING_PROFILE|allowProvisioningUpdates|exportArchive|altool|notarytool|xcodebuild.* archive' "$root/scripts/build.sh"; then
    f="${f:+$f / }署名の ID か配布の命令がある"
fi
record "TC-127 build.sh に CODE_SIGNING_ALLOWED=NO があり、署名の ID と配布の命令がない" "$f"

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
