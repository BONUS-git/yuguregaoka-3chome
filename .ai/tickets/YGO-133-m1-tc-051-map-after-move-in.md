# YGO-133 M1 TC-051 入居のあとの地図
状態: done
M: M1
種類: 基盤構築

## 目的
目標の受け入れ条件 1 を進める。YGO-107（R-082）で切った、FR-114 の部品の TC-051 を受け持つ画面のチケット。
入居のあと（確認まで済ませてログインした住民）の地図の画面を、地図の部品（YGO-132）で作る。

## 依存
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-131（C1 の部品のテストの道具）
  - YGO-132（地図の部品）
  - YGO-117（入居の一覧の API。画面が呼ぶ occupancy）
  - YGO-098（確認まで済ませた登録。自分の住所を `GET /me` で読む）
- 全体の順は `.ai/roadmap.md` §4「M1 の FR のチケット」の表のとおり。

## 前に要らない関係
- YGO-107 の既定の行 3（地図）を YGO-132 と 2 枚に分けた `[assumed]`（理由は YGO-132 の前に要らない関係の節）。

## 範囲
- 対象: FR-114 の TC-051（部品）。
- 画面は `src/client/` に置く `[assumed]`。テストは `test/test_TC_051_map_after_move_in.test.tsx`。
- 入居のあとの地図で、自分の家が中心にあり、窓（見える範囲）は土台の 2 倍。
- 画面が呼ぶ API は許された集合の中だけ。許された集合は `.ai/architecture.md` の C1 の地図の画面の 4 つ（`GET /api/v1/me`・`GET /api/v1/addresses/candidates`・`GET /api/v1/address-book`・`GET /api/v1/addresses/occupancy`。ADR-0084 の D4・D5）。テストは差し替えた `fetch` に来た要求をすべて記録し、集合の外がないことを確かめる。
- M1 でこの画面が実際に呼ぶのは `GET /api/v1/me`（自分の家）と `GET /api/v1/addresses/occupancy`（入居の層）の 2 つにする `[assumed]`。住所録（知り合いの家の印）の経路は M1 の範囲の外で、候補の印は登録の画面のもの（ADR-0084 の D4・D5）。許された集合は 4 つのままで、テストも 4 つの集合で確かめる。
- 画面は `src/client/map/ResidentMapScreen.tsx`。自分の家の印は地図の部品の印の種類 `home`（1 辺 14 の輪郭だけの黒い四角で、入居の層の上に描く）`[assumed]`。
- me と occupancy は開いたときに 1 回ずつ呼び、429 や失敗でも取り直さない。me が読めなければ決まった文だけを出し、occupancy が読めなければ入居の層なしで出す `[assumed]`。

## 直さないところと理由
- 地図の部品そのもの（TC-044）: YGO-132。
- 入居の一覧の API の振る舞い（TC-056〜TC-059）: YGO-117。
- 登録の画面（TC-052〜TC-055・TC-065）: YGO-134・YGO-135。
- 新しい OQ・要回答は 0 件。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-133 M1 TC-051 入居のあとの地図`・`状態: done`・`M: M1`・`種類: 基盤構築`。
2. YGO-131・YGO-132・YGO-117・YGO-098 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-051` を含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
