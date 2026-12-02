# YGO-117 M1 FR-115 入居の一覧の API
状態: open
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
- YGO-105 の既定の行 10（FR-103・114・115）を、YGO-117 と YGO-118 の 2 枚に分けた。FR 3 件と TC 7 件は 1 回の変更に大きいため `[assumed]`。
- 待つもの:
  - YGO-062（テストの土台）と YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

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
