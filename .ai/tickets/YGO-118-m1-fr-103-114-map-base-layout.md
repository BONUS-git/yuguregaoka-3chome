# YGO-118 M1 FR-103・FR-114 地図の土台と配置
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。FR-103 の TC-042・TC-043 と FR-114 の TC-050 を受け持つ（YGO-105、R-080）。
地図の土台の SVG（静的なファイル）と、住所ごとの位置の定義と関数を作る（A-16）。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。
- 前に要るチケット（どれも `状態: done` になるのを待つ）:
  - YGO-089（住所のプールの静的な定義。配置はプールのすべての住所に位置を返す）
  - YGO-117（入居の一覧の API。TC-043 は、地図の経路が occupancy だけであることを確かめる）
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 前に要らない関係
- YGO-105 の既定の行 10 を YGO-117 と 2 枚に分け、このチケットは YGO-117 を待つ `[assumed]`。

## 範囲
- 対象: FR-103（TC-042 単体・TC-043 API）、FR-114（TC-050 単体）。
- 地図の土台の SVG: 色はどれも R=G=B。script・`on*` の属性・外への参照がない。「番-号」の形の文字・住民・数がない。
- 住民 2 人とセッションなしで、土台がバイト単位で同じ。地図の経路は occupancy（YGO-117）だけで、DB に地図の表がない。
- 配置の定義と位置の関数: プールのすべての住所に、番の区画の中の位置を 1 つ返し、プールにない住所には返さない。
- 土台を配る経路: web が C1 の静的なファイル（`src/client/map/town-base.svg`）を `GET /map/town-base.svg`（`/api/v1/` の外）で配る
  （ADR-0083 の D3・`environment.md` §5、api.md §7 F-19）`[assumed]`。

## 直さないところ
- 地図の画面の部品（TC-044・TC-051〜TC-055）: YGO-132〜YGO-135。クライアントの道具: YGO-131。
- 入居の一覧の API（TC-056〜TC-059）: YGO-117。

## 受け入れ確認
1. このチケットの 1〜4 行目が `# YGO-118 M1 FR-103・FR-114 地図の土台と配置`・`状態: done`・`M: M1`・`種類: 実装`。
2. YGO-089・YGO-117 のチケットの 2 行目が `状態: done`。
3. `sh scripts/check.sh` がネットワークなしで終了コード 0 で `check: ok` で終わり、`test-results/junit.xml` で名前に `TC-042`・`TC-043`・`TC-050` をそれぞれ含む `testcase` が passed で、`skipped` がない。
4. テストの値はどれも偽の値。
5. 土台を配る経路の守り（api.md §7 F-19・security.md §3.5・§7 の T-07）: Cookie を読まず `Set-Cookie` を返さない、
   `content-type: image/svg+xml`・`x-content-type-options: nosniff`・`content-security-policy: default-src 'none'` の頭がある、
   流量の制限に数えない（同じ IP の 100 回でも 200 で `rate_limit_buckets` が増えない）ことを、TC-043 のテストで確かめる。
