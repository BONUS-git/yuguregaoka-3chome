#!/bin/sh
# iOS の殻の署名なしのビルドの台本（YGO-214、.ai/app-shell.md §7、ADR-0115 の D4・D5）。
# マスターの手元と CI の macOS で動かす。check.sh からは呼ばない。秘書のジョブでは動かさない。
# 順: Xcode の確かめ → 道具（node_modules・XcodeGen）→ npm run build → dist/ を殻に写す
#     → xcodegen generate → xcodebuild（署名なし・シミュレータ用）。
# 署名・配布・アカウントは扱わない。Xcode がなければ黙って飛ばさず、0 以外で終わる。
set -eu
cd "$(dirname "$0")/.."

need_xcode_major=26 # [assumed]
need_xcodegen_major=2 # [assumed]

fail() {
    echo "build: $1" >&2
    exit 1
}

# 1. Xcode（マスターの用意。ほかの作業より前に確かめる）
if ! command -v xcodebuild > /dev/null 2>&1; then
    fail "マスターの用意が要る: Xcode（主版 ${need_xcode_major} 以上）がない。xcodebuild が見つからない（.ai/environment.md の「マスターが用意するもの」）"
fi
xcode_major=$(xcodebuild -version 2> /dev/null | sed -n 's/^Xcode \([0-9][0-9]*\).*/\1/p' | head -n 1)
if [ -z "$xcode_major" ]; then
    fail "マスターの用意が要る: xcodebuild -version から Xcode の主版を読めない"
fi
if [ "$xcode_major" -lt "$need_xcode_major" ]; then
    fail "マスターの用意が要る: Xcode の主版が ${xcode_major}（${need_xcode_major} 以上が要る）"
fi

# 2. 要る道具
if [ ! -d node_modules/vite ]; then
    sh scripts/prepare.sh
fi
if ! command -v xcodegen > /dev/null 2>&1; then
    if ! command -v brew > /dev/null 2>&1; then
        fail "マスターの用意が要る: xcodegen がなく、入れる brew もない"
    fi
    brew install xcodegen
fi
xcodegen_major=$(xcodegen --version 2> /dev/null | sed -n 's/[^0-9]*\([0-9][0-9]*\)\..*/\1/p' | head -n 1)
if [ "$xcodegen_major" != "$need_xcodegen_major" ]; then
    fail "XcodeGen の主版が ${xcodegen_major:-読めない}（${need_xcodegen_major} が要る）"
fi

# 3. Web のクライアントの組み立て
npm run build

# 4. dist/ を殻に同梱する
[ -f dist/index.html ] || fail "dist/index.html がない（npm run build の出力を確かめる）"
rm -rf app/ios/App/public
mkdir -p app/ios/App/public
cp -R dist/. app/ios/App/public/

# 5. Xcode のプロジェクトを作る（コミットしない）
xcodegen generate --spec app/ios/project.yml --project app/ios

# 6. 署名なしのシミュレータ用のビルド
xcodebuild -project app/ios/App.xcodeproj -scheme App -configuration Debug \
    -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
    -derivedDataPath app/ios/build \
    CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY= build \
    || fail "xcodebuild が失敗した"

# 7.
echo "build: ok（app/ios/build/Build/Products/Debug-iphonesimulator/App.app）"
