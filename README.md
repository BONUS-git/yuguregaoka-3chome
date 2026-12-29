# 夕暮ヶ丘三丁目

## 何か

架空の街の住所をユーザー ID にした非同期型の SNS。郵便受け・朝夕の定時配達・朝刊と夕刊（夜間の組版）・町内掲示板・住所録を軸に、即時性と数値の評価を持ち込まない。公開レポジトリ（All rights reserved）。デプロイはしない（スタックの計画と IaC の設計まで）。

AI 秘書 B.O.N.U.S. が、マスターの構想（[.ai/brief.md](.ai/brief.md)）から企画・設計・実装を進めている。
仕様書が正本で、決定は会話ではなく文書に残す。

文書の読み方: 地図 [.ai/INDEX.md](.ai/INDEX.md)（知りたいこと → 図 → 文書の節）から入り、図 `.ai/diagrams/`、文書の節の順に読む。
`.ai/` の文書の一覧は [.ai/README.md](.ai/README.md)。

## 今の段階

段階は実装。今の M は M1（F-01 架空の住所によるユーザー ID・F-02 アカウント・F-19 架空の街の地図）。

今動くもの:

- `src/routes/` の API（登録・メールの確認・ログインとセッション・プロフィール・住所の候補と入居の一覧・パスワードの再設定・メールとパスワードの変更）
- worker のジョブ: J18（メールの送信。送り先はモックで、外へ送らない）と J14 の掃除（期限切れの登録・トークンなどを消す）
- 登録と地図の画面（`src/client/`）
- `sh scripts/check.sh`（テストと点検をネットワークなしで動かす）

まだないもの:

- M2〜M13 の機能（手紙・朝刊と夕刊・掲示板・住所録・グループ宛ての手紙・完成の提出など。M の範囲は [.ai/roadmap.md](.ai/roadmap.md) §4）
- `scripts/dev-db.sh`（開発の DB の台本）
- iOS の殻は雛形（`app/ios/project.yml`）だけ
- デプロイ

実装済み・未実装・暫定対応の今の状態は [.ai/status.md](.ai/status.md)、段階の計画は [.ai/roadmap.md](.ai/roadmap.md)。

## 動かし方

要るもの: Node.js 26（`package.json` の `engines.node`）と PostgreSQL 18（`initdb`・`pg_ctl`・`psql` がパスにあること）。詳しくは [.ai/environment.md](.ai/environment.md) §3.1。

```sh
sh scripts/prepare.sh   # 依存を入れる（npm ci。ネットワークを使うのはこの段だけ）
sh scripts/check.sh     # すべての確認。ネットワークなし。結果は test-results/ に出る。通れば「check: ok」
```

画面を開く（web は要らない。`CLIENT_DEV_API_TARGET` が空なら開発のサーバーが偽の応答を返す）:

```sh
npm run dev:client
```

`http://127.0.0.1:5173/#/register`（登録）と `http://127.0.0.1:5173/#/map`（地図）を開く。

web と worker を起こすには、開発の DB と環境変数が要る（[.ai/environment.md](.ai/environment.md) §3.2・§8.1）:

```sh
node --import ./scripts/node-ts-hooks.mjs src/server.ts   # web（127.0.0.1:3000）
node --import ./scripts/node-ts-hooks.mjs src/worker.ts   # worker
```

## 構成

| 場所 | 中身 |
|------|------|
| `src/routes/`・`src/http/` | API の経路と、その共通の処理（エラー・Cookie・セッションの確かめ） |
| `src/domain/` | 業務の処理（住所・認証・登録・住民・保持期間・文字の検査） |
| `src/jobs/` | worker のジョブ（キューの入れ方・ハンドラ・実行） |
| `src/adapters/` | 外との境目の差し替え（鍵・メール。開発ではどちらも偽） |
| `src/client/` | 画面（React。登録・地図） |
| `src/app.ts`・`src/server.ts`・`src/worker.ts` | web の組み立て・web の起動・worker の起動 |
| `migrations/` | DB のマイグレーション（SQL） |
| `test/` | テスト（Vitest。名前に TC-NNN を入れる） |
| `scripts/` | `prepare.sh`・`check.sh`・`build.sh` と、`checks/` の点検 |
| `app/ios/` | iOS の殻の雛形 |
| `.ai/` | 設計・計画・図・チケット・ADR |
| `standards/` | 開発の標準 |

## ライセンス

Copyright (c) 2026 i.nanami. All rights reserved.（[LICENSE](LICENSE)）
コードは閲覧用に公開しているもので、利用・改変・再配布の許諾はしていない。
