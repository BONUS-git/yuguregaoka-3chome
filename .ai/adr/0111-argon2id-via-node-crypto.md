# 0111 — パスワードは node:crypto の Argon2id で持つ

- 状態: 採用
- 日付: 2026-12-01

チケット YGO-090 による。パスワードを Argon2id でハッシュにする決定（ADR-0080、`security.md` §3.2）の実装の手段とパラメータを決める。
ADR-0080・ADR-0106 の決定は変えない。

## 背景

ADR-0080 は Argon2id を決めたが、どの実装を使うか・パラメータ・保存の形は決めていなかった。依存を足すとロックファイルを変える変更になる（ADR-0106）。
検証の環境の Node.js 26（`package.json` の `engines.node`）の `node:crypto` には `argon2`（v24.7.0 から）がある。技術の細部なので、マスターに聞かずに決める。

## 決定

- D1 実装 `[assumed]`: `node:crypto` の `argon2`（非同期の形）を使い、依存を足さない。置き場は `src/domain/auth/password.ts`。
- D2 パラメータ `[assumed]`: `argon2id`、メモリ 19,456 KiB・反復 2・並列 1、塩はハッシュごとに 16 バイトの乱数、出力 32 バイト（OWASP の推奨の最小の組）。
- D3 保存の形 `[assumed]`: PHC の文字列 `$argon2id$v=19$m=<KiB>,t=<反復>,p=<並列>$<塩>$<出力>`（塩と出力は = のない base64）を `credentials.password_hash` に書く。照合は文字列に記録したパラメータで計算し直し、`timingSafeEqual` で比べる。パラメータを上げるときは、古い文字列も照合でき、ログインのときに作り直せる。

## ほかの案

- `argon2` などの npm のパッケージ: ネイティブのビルドの依存が増え、ロックファイルを変える。組み込みで足りるので退けた。
- scrypt（`node:crypto` に前からある）: ADR-0080 の Argon2id と食い違う。退けた。

## 結果

- 登録（YGO-090）がハッシュを書き、TC-014 が `$argon2id$` で始まることと照合を確かめる。ログイン（FR-092 のチケット）は `verifyPassword` を使う。
- 検証の環境の Node.js の主版を下げるときは、`argon2` があることを確かめる。
