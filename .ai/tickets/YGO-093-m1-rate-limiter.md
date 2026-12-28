# YGO-093 M1 流量の制限の部品
状態: done
M: M1
種類: 実装

## 目的
目標の受け入れ条件 1 を進める。YGO-071 の範囲の 7 枚に足した部品のチケット。
TC-019 は「429 では `auth_tokens` の行も J18 もできない」を確かめるので、登録の受け付け（YGO-094）の前に、`rate_limit_buckets` で数える流量の制限（`.ai/security.md` §3.5、ADR-0088）が要る。前の部品を今の M のチケットとして切る決まりで、このチケットで切る。

## 依存
- 全体の順（`.ai/roadmap.md` §4「M1 の FR のチケット」）: 各チケットは、表の「前に要るチケット」に書いたチケットだけを待つ。YGO-093 は YGO-084 を待たない。
- 前に要るチケット（どれも `状態: done` になるのを待つ）: YGO-077（6 表のチケット。`rate_limit_buckets`）・YGO-080（差し替えられる時計。窓の区切り）。
- 待つもの:
  - YGO-062（テストの土台）。どのチケットも待つので、前に要るチケットの箇条に書かない（`.ai/roadmap.md` §4 の表の下の文）。
  - YGO-078（`package.json` とロックファイル）。
  - 秘書の CI の定義（`check.yml`）の `prepare.sh` の段（ADR-0109 の D2・G-079）。CI が緑になるのはそのあと。このチケットの `done` は、`sh scripts/check.sh` がネットワークなしで通ることで決める `[assumed]`。

## 範囲
- `rate_limit_buckets` で数え、上限を超えたら 429（`rate_limited`）を返す部品（`src/rate-limit/`）。値と対象の経路は `security.md` §3.5・ADR-0088 のとおりで、`src/rate-limit/rules.ts` の 1 か所で定義する。
  - `createRateLimiter({ db, clock, hmacKey })` の `hit(route, { ip, email, residentId })` が、その経路に当たる規則をすべて数え、どれか 1 つでも超えたら `{ limited: true, rule }` を返す。`db` は `pg.Pool`（呼ぶ側のトランザクションとは別の 1 文で先に書く）、`hmacKey` は `RATE_LIMIT_HMAC_KEY`、時計は YGO-080 の差し替えられる時計。
  - 窓の始まりは UNIX 時刻 0 から窓の幅で切り下げ、1 日の窓は UTC の 0 時で区切る `[assumed]`。IPv4 射影の IPv6 は IPv4 として数える `[assumed]`。1 つの要求の規則は複数行の 1 文で、行を `key` の順に並べて数える `[assumed]`。
  - `replyRateLimited(reply)` が 429 `rate_limited`（`api.md` §5 の形、`Retry-After` なし）を返す。文面は `[assumed]`。
- 部品を確かめる TC として種類「部品」の TC-074 を `.ai/tests/test-plan.md` に足し、`test/test_TC_074_rate_limiter.test.ts` で確かめる。
- 経路につなぐのは使う FR のチケット（YGO-094 ほか）。経路につないだ 429 は、その FR の TC（TC-019 の 429 の場合ほか）で確かめる。

## 直さないところ
- FR を持たない（部品）。経路への組み込み（YGO-094・YGO-095 ほか）と、ほかの経路の 429 の TC: TC-011 は YGO-110、TC-029 は YGO-124、TC-031 は YGO-125、TC-038 は YGO-115、TC-059 は YGO-117。
- 候補の取得と登録の経路（YGO-090）・`src/app.ts`・`src/config.ts`・migrations。

## 受け入れ確認
1. このチケットの 1〜3 行目が `# YGO-093 M1 流量の制限の部品`・`状態: done`・`M: M1`。
2. 部品が `security.md` §3.5・ADR-0088 の値を 1 か所の定義から読む（TC-074 が定義と §3.5 の表を突き合わせる）。
3. TC-074 のテストが `test-results/junit.xml` にあり、skip なしで通る。
4. `sh scripts/check.sh` が通る。
