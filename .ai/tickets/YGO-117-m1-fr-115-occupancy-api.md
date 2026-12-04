# YGO-117 M1 FR-115 入居の一覧の API
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-115 の TC-056〜TC-059 を受け持つ（YGO-105、R-080）。
認証なしで呼べる `GET /api/v1/addresses/occupancy` を作る（`api.md` §4、ADR-0084 の D10・D15、`security.md` §4.2 の入居の一覧）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-089（住所のプールの静的な定義。全住所を番・号の順に並べる）
  - YGO-090（候補の経路。TC-059 は occupancy と candidates を合わせて数える）
  - YGO-091（空き家の扱い。`vacant_*` を `false` にする）
  - YGO-092（期限切れの登録を J14 が消すこと。TC-058）
  - YGO-093（流量の制限の部品。TC-059）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 前に要らない関係
- YGO-105 の既定の行 10（FR-103・114・115）を、YGO-117 と YGO-118 の 2 枚に分けた。FR 3 件と TC 7 件は 1 回の変更に大きいため `[assumed]`。
- YGO-118（地図の土台と配置）は待たない。この API は地図の画面に依らない。逆に YGO-118 がこのチケットを待つ（YGO-147）。

## 範囲
- 対象: FR-115（TC-056・TC-057・TC-058・TC-059、どれも API）。
- 認証なしで 200。全住所を番・号の数の順に並べ、項目は `address`・`occupied` だけ。セッションがあってもなくても同じ応答。
- active と dormant の住所は `occupied: true`、行なしと `vacant_*` は `false`。
- 要求のときの状態を返す（登録の直後は `true`、J14 が期限切れの登録を消したあとは `false`）。
- occupancy と candidates を合わせて IP ごとに 10 分 60 回まで通り、61 回目が 429。
- YGO-091 の承認待ちの変更が触るファイル（候補から空き家を除くコードとそのテスト）は、YGO-091 の完了を待って使い、このチケットでは書き換えない。

## 直さないところ
- 地図の土台と配置（TC-042・TC-043・TC-050）: YGO-118。
- 地図の部品（TC-044・TC-051〜TC-055）: YGO-132〜YGO-135。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-117 M1 FR-115 入居の一覧の API`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-089・YGO-090・YGO-091・YGO-092・YGO-093 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-056`・`TC-057`・`TC-058`・`TC-059` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
5. 経路の守り（security.md §3.5・ADR-0088・ADR-0084 の D18）: occupancy と candidates は規則 `addresses_ip` を共有し、同じ IP で合わせて 10 分 60 回まで 200、61 回目はどちらの経路でも 429 `rate_limited`（api.md §5 の本文、`Retry-After` なし）。別の IP と次の窓は 200、窓の終わりの 1 ms 前は 429、数えの行は IP ごとに 1 行（TC-059）。
6. 断る条件: 流量の制限のないアプリは 500 `internal`。DB のないアプリでも流量の制限を DB を読む前に掛ける（60 回目まで 500、61 回目は 429）（TC-059）。
7. 応答は `Cache-Control: no-store` で `Set-Cookie` を返さず、件数・状態の値・名前の語を含まない。Cookie なし・正しいセッション・壊れた Cookie で本文がバイト単位で同じ（TC-056）。
8. 書く経路はない（`POST`・`PUT`・`PATCH`・`DELETE` は 404）（TC-059）。
9. 本番のプロキシの後ろでの IP の扱い（`trustProxy`）は G-090 に持ち越す（流量の制限の IP は `request.ip`）。

## 実装
- `src/domain/addresses/occupancy.ts`（新規）: `listOccupancy`。`addresses` を 1 回だけ読み、`ADDRESS_POOL` の順に `{ address, occupied }` を返す。プールの外の行は無視する `[assumed]`。
- `src/routes/addresses.ts`: `GET /api/v1/addresses/occupancy` を足し、candidates と同じ onRequest の流量の制限を共有する形にした。
- `src/rate-limit/limiter.ts`: 頭のコメントのつないだ経路に occupancy を足した（コードは変えない）。
- テスト: `test/test_TC_056_occupancy_public_order_fields.test.ts`・`test/test_TC_057_occupancy_status_mapping.test.ts`・
  `test/test_TC_058_occupancy_current_state.test.ts`・`test/test_TC_059_occupancy_candidates_shared_rate_limit.test.ts`。
- 文書: `api.md` §7 F-19 に `no-store`・`Set-Cookie` なしを足し、`tests/test-plan.md` の TC-056・TC-059 の行に経路の守りを足した。
