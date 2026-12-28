# 0124 — 信じるプロキシを TRUST_PROXY の IP・CIDR で選ぶ

- 状態: 採用
- 日付: 2026-12-29

チケット YGO-232 による（G-090）。

## 背景

IP ごとの流量の制限（`ipRateLimit`、`src/http/session-auth.ts`）は、主体に Fastify の `request.ip` を使う。`buildApp` が `trustProxy` を渡さないと、ロードバランサ（`environment.md` §6.1）の後ろでは、すべての要求がロードバランサの 1 つの IP として数えられる。逆に、誰の `X-Forwarded-For` でも信じると、利用者が IP を偽って制限を逃れられる。

## 決定

**web は環境変数 `TRUST_PROXY` に、信じるプロキシの IP アドレスか CIDR のカンマ区切りの一覧を受け取る。設定がなければ信じない。**

1. **D1 変数と既定** `[assumed]`: `TRUST_PROXY`。web だけが読み、秘密ではなく、任意。設定なし・空は `trustProxy: false` で、`X-Forwarded-For` を無視し接続の相手の IP を使う。
2. **D2 値の形** `[assumed]`: IP アドレス（IPv4・IPv6）か CIDR（IPv4 は prefix 1〜32、IPv6 は 1〜128）をカンマで区切る。前後の空白は取る。`true`・`*`・ホップの数・`loopback` などの名前・範囲の外の IP や CIDR・全体を表す CIDR（prefix 0。`0.0.0.0/0`・`::/0`。`true` と同じく誰の `X-Forwarded-For` も信じる）は `ConfigError` で断る（要素ごとに 1 件）。誰でも IP を偽れる設定になる、または構成が変わったときに気づかず誤るため。
3. **D3 主体の決め方**: Fastify（proxy-addr）の決まりどおり、`X-Forwarded-For` を右からたどり、信じるプロキシでない最初のアドレスを `request.ip` とする。左に足された偽の値は使わない。接続の相手が信じるプロキシでなければ、`X-Forwarded-For` を無視してその相手を使う。
4. **D4 渡し方**: `loadWebConfig` が `trustProxy: string[]` を返し、`startWeb` が `buildApp({ trustProxy })` に渡す。`buildApp` は一覧が空か省かれていれば `false`、あればその一覧を `Fastify` に渡す。
5. **D5 本番の値**: ロードバランサのアドレスの範囲はデプロイの側で `TRUST_PROXY` に入れる（`environment.md` §6.1）。このレポジトリでは値を持たない。

## 代わりの案（選ばなかった理由）

- **`trustProxy: true`・`*`**: 左端の値まで信じるので、利用者が IP を偽れる。
- **ホップの数（`1` など）**: 構成が変わる（プロキシが増える・減る）と、気づかず偽の値や別のプロキシを主体にする。
- **名前（`loopback` など）**: 範囲が読み手に見えにくい。IP・CIDR で明示する。
- **常に信じない**: ロードバランサの後ろで全要求が 1 つの IP に数えられ、制限が使えなくなる。

## 影響

- `.ai/security.md` §3.5、`.ai/environment.md` §3.2・§6.1・§8.1、`.ai/gaps.md` G-090 を、この決定にそろえる。
- テストは TC-155（設定の読み込み・断る条件・`buildApp` だけでの IP・入口と本物の limiter）。
