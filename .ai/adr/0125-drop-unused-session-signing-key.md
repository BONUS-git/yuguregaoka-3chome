# 0125 — 使わない SESSION_SIGNING_KEY を設定から除く

- 状態: 採用
- 日付: 2026-12-29

チケット YGO-233 による（G-094）。

## 背景

web は `SESSION_SIGNING_KEY` を必須として読み込むが、どこにも使っていない。セッションの Cookie の値とトークン（`Authorization: Bearer`）は署名しない 32 バイトの乱数で、サーバーは値の SHA-256（`sessions.token_hash`）で `sessions` を引く（ADR-0116 の D1、`security.md` §3.3）。

## 決定

**`SESSION_SIGNING_KEY` は設定から除く。Cookie の値にもトークンにも署名しない。**

1. **D1 署名しない** `[assumed]`: `SESSION_SIGNING_KEY` は環境変数の一覧から除き、web も worker も読まない。値は SHA-256 で `sessions` を引くので、署名を足しても守りは増えない。
2. **D2 相手の秘密の一覧からも除く** `[assumed]`: どのプロセスの秘密でもなくなるため、worker が断る名前の一覧から除く。web の秘密を worker から外す守りは、残る `RESET_TOKEN_SIGNING_KEY`・`RATE_LIMIT_HMAC_KEY`・`EMAIL_HMAC_KEYRING` で続く。設定は名前で読み env を列挙しないので、古い値が残っていても読まれない。
3. **D3 セッションの無効化** `[assumed]`: セッションをすべて無効にするときは `sessions` の行を消す。どの鍵の入れ替えでもセッションは無効にならない。

## 代わりの案（選ばなかった理由）

- **HMAC の署名を付ける**: 守りが増えず、セッションの形式の変更と鍵の入れ替えの手順が増える。
- **必須のまま残す**: 使わない秘密を管理し続けることになる。
- **設定されていたら起動を断る**: 古い環境が無用に止まる。読まなければ害はない。

## 影響

- `src/config.ts`: `WEB_ENV_NAMES`・`WORKER_FOREIGN_SECRET_NAMES`・`WebConfig` から除く。
- `environment.md` §8.1・§8.3、`security.md` §6.1・§6.3・§6.4、`deploy/readiness.md` の秘密は 10 個になる。
- TC-072・TC-090 を直す。
