# デプロイの準備書（デプロイしない前提）

- 確かめた M: M1
- 日付: 2026-11-27
- チケット: YGO-068（G-077）
- 根拠: `requirements.md`（NFR-071・NFR-072・NFR-074・NFR-079・NFR-080）・`environment.md` §5〜§10・`roadmap.md` §9・`open-questions.md` §2・ADR-0009・0010・0021・0052・0076・0086・0091・0096・0098

スタックの計画と IaC の設計がどこにあり、どこまで決まっているかを確かめる文書。計画の正本は `environment.md` で、ここは正本の節を指すだけにし、新しい決定をしない。

---

## §1 デプロイはしない

- **自律の段階は L0**: 秘書はデプロイ・IaC の適用・クラウドの契約・アカウントの作成・ドメインの取得をしない（NFR-071・NFR-072、`environment.md` §10.1）。費用の発生を伴う操作はマスターの事前承認を得る（NFR-080）。
- この文書は実際の値を書かない。アカウントの ID・プロファイル名・ドメイン・鍵の場所・事業者の名前は、種類と状態だけを書く（公開レポジトリ）。
- **配布の項目は置かない**: Web アプリ（ADR-0009。通知は Web Push、ADR-0076）で、ネイティブアプリではないため、ストアへの配布と署名の項目はない。
- §2 の表の状態の言葉は次の 4 つだけ。

| 状態 | 意味 |
|------|------|
| 未確認 | まだ設計も確かめもしていない |
| 秘書が決めた | 秘書が ADR か正本の文書で設計を決めた（値は入れていない） |
| マスターの用意が要る | 費用・契約・公開の範囲にかかわり、マスターが決めるか用意する（OQ で持ち越し） |
| 用意済み | デプロイに使える形で用意されている |

## §2 サーバー側の項目

| 項目 | 種類 | 状態 | 根拠・メモ |
|------|------|------|-----------|
| クラウドのアカウントと権限（プロファイル・ロール） | アカウント・権限 | マスターの用意が要る | 事業者とアカウントは OQ-085 (1)。権限の分け方（web・worker・運用者の CLI・IaC の実行を別の権限にし、固定のアクセスキーを渡さない）は `environment.md` §7.2 の identity のモジュールと ADR-0052 の D7 で設計済み |
| リージョン | 構成 | 未確認 | 事業者が決まってから決める（OQ-085 (1)）。バックアップを同じ事業者の別の地域に写すことだけを `environment.md` §6.5 に `[assumed]` で置いた |
| ドメインと DNS と TLS | 名前・証明書 | マスターの用意が要る | ドメインは OQ-085 (5)。デプロイしない間は取らない（NFR-072）。TLS はロードバランサで終端し、外から届くのは 443 だけ（`environment.md` §6.1）。費用の式は §9 のドメインと証明書の行 |
| 秘密の値（名前だけ） | 秘密 | 秘書が決めた | `environment.md` §8.1 で「秘密」が「はい」の 11 個: `DATABASE_URL`・`SESSION_SIGNING_KEY`・`RESET_TOKEN_SIGNING_KEY`・`RATE_LIMIT_HMAC_KEY`・`LETTER_KEYRING`・`EMAIL_KEYRING`・`EMAIL_HMAC_KEYRING`・`VAPID_PRIVATE_KEY`・`LLM_API_KEY`・`NEWS_SOURCE_CREDENTIALS`・`MAIL_SERVICE_CREDENTIALS`。保管と渡し方は §8.2、鍵の入れ替えは §8.3（ADR-0021・ADR-0052 の D7・D8）。値は入れていない |
| 費用の見積もり（上限の中か） | 費用 | マスターの用意が要る | 量と式は `environment.md` §9、LLM は `roadmap.md` §9.1（ADR-0086）。上限は OQ-085 (3)・OQ-047・OQ-049 で持ち越し。金額も上限もないので、上限の中かは確かめられない |
| IaC（OpenTofu の plan） | IaC | 秘書が決めた | ADR-0052 の D4（道具は OpenTofu）・D5（事業者は選ばず、コードはまだ書かない）・D6（CI から適用しない）。決めたのは設計だけ（`environment.md` §7.1〜§7.3）。`infra/` のコードはなく、plan は動かしていない。plan を動かすのは §7.4 の 2 |
| バックアップ | DB・ストレージ | 秘書が決めた | `environment.md` §6.5。DB はマネージドの PostgreSQL（ADR-0010）の毎日の全体と WAL を 30 日（ADR-0091）。消去の控えと再生（ADR-0096）。オブジェクトストレージは版を持たず紙面は DB から組み直す（ADR-0098）。復元の練習の検証環境は OQ-085 (2) |
| 監視 | 監視・アラート | 秘書が決めた | `environment.md` §6.6・`async.md` §7・NFR-074。J0 の `alert=` の行と心拍、閾値は §6.6 の表。知らせる先は OQ-085 (4) で持ち越し（デプロイしない間は置かない） |
| 戻し方 | 運用の手順 | 未確認 | DB の復元は `environment.md` §6.5 で設計済み。アプリの版を前の版に戻す手順はまだ設計していない `[assumed]`（デプロイの準備で、運用の手順の文書 `report.md`（NFR-075）と一緒に書く） |

## §3 計画の正本との対応

| 項目 | 正本 | 状態 |
|------|------|------|
| CI の計画 | `environment.md` §5 | 設計済み |
| 構成 | `environment.md` §6.1 | 設計済み・値は OQ で持ち越し |
| 大きさ | `environment.md` §6.2 | 設計済み |
| 外への通信 | `environment.md` §6.3 | 設計済み・値は OQ で持ち越し |
| プッシュサービスの許可のホストと VAPID の鍵 | `environment.md` §6.4 | 設計済み・値は OQ で持ち越し |
| バックアップと復元 | `environment.md` §6.5 | 設計済み・値は OQ で持ち越し |
| 監視とアラート | `environment.md` §6.6 | 設計済み・値は OQ で持ち越し |
| IaC の道具 | `environment.md` §7.1 | 設計済み |
| ディレクトリとモジュール | `environment.md` §7.2 | 設計済み |
| 状態（state）と秘密 | `environment.md` §7.3 | 設計済み |
| 適用の手順 | `environment.md` §7.4 | 設計済み・値は OQ で持ち越し |
| 環境変数の一覧 | `environment.md` §8.1 | 設計済み・値は OQ で持ち越し |
| 保管と渡し方 | `environment.md` §8.2 | 設計済み・値は OQ で持ち越し |
| 鍵の入れ替えの手順 | `environment.md` §8.3 | 設計済み |
| 費用の見積もりの考え方 | `environment.md` §9 | 設計済み・値は OQ で持ち越し |
| OQ-085（本番の事業者・検証環境・費用の上限・知らせる先・ドメイン） | `environment.md` §6・§6.6・§7・§8.2・§9 | 持ち越し |
| OQ-049（本番のメール送信サービスと費用の上限） | `environment.md` §6.3・§9 のメール送信の行 | 持ち越し |
| OQ-047（外部 LLM の確定と費用の上限） | `environment.md` §6.3 の LLM の送り先、`roadmap.md` §9.1 | 持ち越し |
| OQ-062（外部 LLM の確定と費用の上限） | `environment.md` §6.3 の LLM の送り先、`roadmap.md` §9.1 | 持ち越し |
| OQ-060（外のニュースの配信元） | `environment.md` §6.3 の送り先・§8.1 の `NEWS_SOURCE_CREDENTIALS` | 持ち越し |
| OQ-065（成人向けの言葉の一覧の置き場） | `environment.md` §8.1 | 持ち越し |

- OQ の 6 行の並びは `environment.md` §10.2 と同じで、状態は `open-questions.md` §2 の表と同じ `持ち越し`。デプロイの準備の前にマスターに聞く（そのとき要回答にする）。

## §4 デプロイの前に残るもの

- `environment.md` §7.4 の 1〜4 の順に進める（手順はそこにだけ書く）。1 のマスターの承認（OQ-085・NFR-080）がないうちは、2 以降に進まない。
- G-078: 道具の主版の一覧は `environment.md` §5.1 の表にある（YGO-069 で閉じた。`.ai/gaps.md`）。
- G-079: CI の定義に `sh scripts/prepare.sh` の段を `sh scripts/check.sh` の前に足す（入れるのは秘書、ADR-0110 の D2。`.ai/gaps.md`）。確かめた事実（YGO-101、2026-11-30）: レポジトリに `.github/` がなく `check.yml` もないので、CI の定義に `sh scripts/prepare.sh` の段も `sh scripts/check.sh` の段もない。G-079 は閉じない。秘書に伝えること: 決まった形の `check.yml` を入れるとき、`sh scripts/prepare.sh` の段を `sh scripts/check.sh` の段の前に置く（段がないと CI が緑にならず M1 の達成を止める。マスターへの要回答ではない）。秘書が `check.yml` を入れたあと、続きのチケット YGO-105 が読み直して確かめた事実を G-079 に記録し、この箇条と `environment.md` §5 を今の状態に書き直す。段が前にあれば G-079 を閉じ、ないか後ろにあれば閉じずに秘書に伝え、題に G-079 を付けた続きのチケットを切る（ADR-0110 の D4・D6・D8。CI の定義の事実は受け入れ確認に入れない）。
- G-080: 一覧は Bash・`node -v`・`npm --version`・`npm_config_cache` を付けた `npm install --package-lock-only --ignore-scripts`・`sh scripts/prepare.sh`・`sh scripts/check.sh`。実装のジョブで動くのは Bash の道具と `node -v`（`v26.13.1`）・`sh scripts/check.sh`（`check: ok`）。`npm --version` と `sh scripts/prepare.sh` は変更 20261128-c35a9e の実装のジョブで拒まれた（20261128-c15d66 に続いて 2 回。YGO-088 の「止まっている理由」の節）。npm のロックファイルの作成は一覧にあるが、実装のジョブではまだ動かしていない（許されているかは確かめていない）。秘書が許すのは残りの 3 つ（`npm --version`・npm のロックファイルの作成・`sh scripts/prepare.sh`）で、実装のジョブの実行の設定に、拒まれた 2 つ（`npm --version`・`sh scripts/prepare.sh`）と、まだ動かしていない 1 つ（npm のロックファイルの作成）を許すルールを足す（止まっているのは YGO-078。与えるのは秘書のジョブの実行の設定。`environment.md` §5 の「ジョブがコマンドを動かす権限」。道具を入れること、OQ-086 とは別。`.ai/gaps.md`）。これらが許されないまま YGO-078 を出し直しても進まない（G-082）。許したあと、実装のジョブで一覧が動くのを確かめるのは YGO-088。
- §2 で「未確認」の 2 行（リージョン・戻し方）と「マスターの用意が要る」の 3 行。「用意済み」の行はまだない。
