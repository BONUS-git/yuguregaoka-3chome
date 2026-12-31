# 地図（INDEX）

読む順（DLG-14）: 1. この地図 → 2. 図（`.ai/diagrams/`） → 3. 地図が指す文書の節だけ。
今の M は M1（住所・アカウント、F-01・F-02・F-19）。図は M1 の範囲で確かめてある。

## 知りたいこと → 図 → 文書の節

| 知りたいこと | 図 | 文書の節 |
|---|---|---|
| M1 で誰が何をできるか | `.ai/diagrams/m1-usecases.md` | `.ai/mvp.md` (a)・(b)、`.ai/roadmap.md` §4 の M1 の行、`.ai/features.md` §2 の F-01・F-02・F-19 |
| 要件ごとの向かう M・仕様・受け入れ条件・前提 | なし | `.ai/allocation.md` |
| 名前・通しのテスト・要求仕様の作り方・設計文書の要件（REQ-001・REQ-008・REQ-009・REQ-011・REQ-045〜REQ-047・REQ-049）を受ける行と確かめ方 | なし | `.ai/requirements.md` §4.6〜§4.10 の「要件」の列（NFR-093〜NFR-095・NFR-109〜NFR-113）、`.ai/tests/test-plan.md` の TC-105〜TC-110 と MC-004・MC-005、`.ai/brief-map.md` の 4 列目、`.ai/roadmap.md` §4 の YGO-187〜YGO-193、`.ai/gaps.md` の G-126・G-129（YGO-184）・G-131〜G-135（通しの M2〜M6 の区間）、ADR-0121（REQ-011 は M6 に置き、通しを M ごとの区間で確かめる。YGO-209）、TC-110 のテストは `test/test_TC_110_m1_design_docs.test.ts`（YGO-192）、名前の台本 `scripts/checks/project-name.sh` とそのテスト `test/sh/test_TC_105_project_name_check.sh`（TC-105）、構想の対応の台本 `scripts/checks/brief-map.sh` とそのテスト `test/sh/test_TC_107_brief_map_check.sh`（TC-107）、番号と機能・段階の対応の台本 `scripts/checks/fr-feature-stage.sh` とそのテスト `test/sh/test_TC_108_fr_feature_stage_check.sh`（TC-108）、未確定事項の整合の台本 `scripts/checks/open-questions.sh` とそのテスト `test/sh/test_TC_109_open_questions_check.sh`（TC-109） |
| 最初の成果物の文書（未確定事項の一覧・アーキテクチャ・DB・API・非同期処理・ロードマップ。REQ-081〜REQ-085・REQ-087）を受ける行と確かめ方 | なし | `.ai/requirements.md` §4.6 の「要件」の列（NFR-096・NFR-104〜NFR-108）、`.ai/tests/test-plan.md` の TC-117〜TC-122、`.ai/roadmap.md` §4 の YGO-200〜YGO-205、`.ai/gaps.md` の G-128（YGO-186） |
| 未確定事項の一覧の表と本文の見出しの 1 対 1 の確かめ（REQ-081・NFR-104・TC-117） | なし | `scripts/checks/open-questions-table.sh`（TC-117 の台本。YGO-200）と `test/sh/test_TC_117_open_questions_table_check.sh`（そのテスト） |
| アーキテクチャの表・プロセスの割り当て・図の地図への掲載の確かめ（REQ-082・NFR-105・TC-118） | なし | `scripts/checks/architecture.sh`（TC-118 の台本。YGO-201）と `test/sh/test_TC_118_architecture_check.sh`（そのテスト） |
| DB 設計方針の節・表の一覧・関連 ADR（内部 ID と暗号化）の確かめ（REQ-083・NFR-106・TC-119） | なし | `scripts/checks/db-policy.sh`（TC-119 の台本。YGO-202）と `test/sh/test_TC_119_db_policy_check.sh`（そのテスト） |
| API 設計方針の共通の決まりの節・機能ごとの経路の節・エラーのコードの一覧の確かめ（REQ-084・NFR-107・TC-120） | なし | `scripts/checks/api-policy.sh`（TC-120 の台本。YGO-203）と `test/sh/test_TC_120_api_policy_check.sh`（そのテスト） |
| 非同期処理設計のジョブの表のきっかけ・入力と詳細の節の冪等・失敗の確かめ（REQ-085・NFR-108・TC-121） | なし | `scripts/checks/async-jobs.sh`（TC-121 の台本。YGO-204）と `test/sh/test_TC_121_async_jobs_check.sh`（そのテスト） |
| ロードマップの段階 2・3 の段階・依存・受け入れ条件、M ごとの FR と、mvp.md (b)・features.md §2 との一致、費用の見積もりの置き場の確かめ（REQ-087・NFR-096・TC-122） | なし | `scripts/checks/roadmap-placement.sh`（TC-122 の台本。YGO-205）と `test/sh/test_TC_122_roadmap_placement_check.sh`（そのテスト） |
| 開発の進め方（ロードマップ・実装・問題の修正・要回答・再発防止・自己更新の承認・要求仕様書・機能一覧。REQ-050・REQ-051・REQ-053・REQ-055・REQ-075・REQ-076・REQ-079・REQ-080）を受ける行と確かめ方 | なし | `.ai/requirements.md` §4.6・§4.8 の「要件」の列（NFR-054・NFR-096〜NFR-103）、`.ai/tests/test-plan.md` の TC-111〜TC-116 と MC-006〜MC-009、`.ai/roadmap.md` §4 の YGO-194〜YGO-199、`.ai/gaps.md` の G-127（YGO-185）、`scripts/checks/roadmap.sh`（TC-111 の台本。YGO-194）と `test/sh/test_TC_111_roadmap_check.sh`（そのテスト）、`scripts/checks/fix-script-runs.sh`（TC-112 の台本。YGO-195）と `test/sh/test_TC_112_fix_script_runs_check.sh`（そのテスト）、`scripts/checks/open-questions-scope.sh`（TC-113 の台本。YGO-196）と `test/sh/test_TC_113_open_questions_scope_check.sh`（そのテスト）、`scripts/checks/retro-checks.sh`（TC-114 の台本。YGO-197）と `test/sh/test_TC_114_retro_checks_check.sh`（そのテスト）、`scripts/checks/requirements-form.sh`（TC-115 の台本。YGO-198）と `test/sh/test_TC_115_requirements_form_check.sh`（そのテスト）、`scripts/checks/feature-stage-mvp.sh`（TC-116 の台本。YGO-199）、`test/sh/test_TC_116_feature_stage_mvp_check.sh`（そのテスト）、`test/sh/test_TC_125_check_node_stage.sh`・`test/sh/test_TC_126_check_base_files.sh`（TC-114 が数える確かめの不足の節の `check.sh` の段のテスト。YGO-197） |
| M1 で動くコンポーネントと呼び出し | `.ai/diagrams/m1-components.md` | `.ai/architecture.md` §2・§3・§5、`.ai/api.md` §2.5 |
| クライアントの API の呼び出しと業務のロジック（UI から分けたモジュール `src/client/api/`） | `.ai/diagrams/m1-components.md` | `.ai/architecture.md` §2 の C1、`.ai/requirements.md` の FR-129、`.ai/tests/test-plan.md` の TC-093、ADR-0113 の D1・ADR-0115 |
| 地図で住所を選んで登録し、ログインするまで | `.ai/diagrams/m1-registration-sequence.md` | `.ai/api.md` §7 F-01・F-02・F-19、`.ai/security.md` §3.1〜§3.5 |
| 住所の状態・入居の読み方・確認とセッションの状態 | `.ai/diagrams/m1-address-account-states.md` | `.ai/db.md` §2 の `addresses`（住所のプールの範囲は ADR-0110）・§4 の状態遷移図、`.ai/security.md` §3.3・§3.4 |
| M1 の表と列 | `.ai/diagrams/m1-er.md` | `.ai/db.md` §2 の住民・住所、`.ai/security.md` §3.3 |
| 架空の街の地図（画像・印・入居の層） | `.ai/diagrams/m1-components.md`・`.ai/diagrams/m1-usecases.md` | `.ai/architecture.md` §2 の C1、`.ai/api.md` §7 F-19、ADR-0061・0083・0084 |
| 住所の列挙と探り（入居の一覧・プロフィールの 404・流量の制限） | `.ai/diagrams/m1-components.md` | `.ai/security.md` §3.5 の規則の表・§7 の T-05、`.ai/api.md` §7 F-01・F-19、`.ai/roadmap.md` A-12、ADR-0084 の D16・ADR-0088 |
| 年齢と誕生日 | `.ai/diagrams/m1-er.md`・`.ai/diagrams/m1-registration-sequence.md` | `.ai/db.md` §2 の `residents`、`.ai/api.md` §7 F-02、ADR-0093 |
| プロセスの分け方（web / worker）と C1〜C13 の置き場 | `.ai/diagrams/m1-components.md` | ADR-0100、`.ai/architecture.md` §1 の 1・§2 の「動くプロセス」の列 |
| M1 の FR の一覧 | — | `.ai/roadmap.md` §4 の「今の M の範囲」、`.ai/mvp.md` (b)（FR-128〜FR-131 の受け入れ条件を含む） |
| スマホの端末で使える形とネイティブ化への備え（レスポンシブとタッチ・UI からのモジュールの分離・トークンの認証・API の版） | `.ai/diagrams/m1-components.md` | 幅とタッチの実装は `src/client/map/`・`src/client/registration/`・最上位の `index.html`（viewport）で、テストは `test/test_TC_092_responsive_touch.test.tsx`。API の契約の版は `.ai/api.md` §3 の「契約の版」（FR-131、ADR-0113 の D1。モジュールの版は `src/client/api/contract.ts` の `API_CONTRACT_VERSION`）で、テストは `test/test_TC_096_api_contract_version.test.ts`（YGO-159）。`.ai/requirements.md` §3.12 の FR-128〜FR-131・§4.5 の NFR-049、`.ai/api.md` §10・`.ai/db.md` §8・`.ai/async.md` §9 の FR-128〜FR-131 の行（YGO-167）、`.ai/roadmap.md` §4 の M1 の行・MVP の範囲の文・受け入れ条件の A-20（ジョブが確かめる）と A-21（マスターが確かめる）・§7 のネイティブアプリの行、`.ai/brief-map.md` の WAL-01 の段落、`.ai/tests/test-plan.md` の TC-092〜TC-096 と「手動の確かめ」の MC-001〜MC-003、ADR-0113（M1 に入れる）・ADR-0114（幅とタッチの操作の決まり）・ADR-0115（WAL-01 と MVP の後の WebView のアプリ化）・ADR-0116（Cookie とトークンのセッション。トークンの発行・`Authorization: Bearer`・CSRF の条件・流量の制限）、ADR-0123（Cookie だけの状態を変える要求の Origin・独自ヘッダの検査。`src/http/cookie-csrf.ts`、テストは `test/test_TC_148_cookie_csrf_origin_guard.test.ts`、YGO-224）、`.ai/tickets/YGO-149-mvp-scope-mobile-web-native-ready.md`（子 A〜H の分け方）、子 A〜D のチケット YGO-162〜YGO-165（A: MVP の範囲の文・B: `mvp.md`・C: ADR-0009 の置き換え・D: ADR-0090 の置き換え）、子 E〜H のチケット YGO-157〜YGO-160、MC-001〜MC-003 で画面をブラウザに開く入口のスクリプト（`src/client/main.tsx`・`src/client/ClientRoot.tsx`）と `npm run dev:client`（最上位の `vite.config.ts`、`.ai/environment.md` §3.2。部品のテストは `test/test_TC_100_client_entry_parts.test.tsx`）の YGO-169（`.ai/gaps.md` G-109） |
| M1 の TC が依存する M0 の土台のチケットと依存の順 | — | `.ai/roadmap.md` §4 の「M1 の土台のチケット」（YGO-062・YGO-078・YGO-075・YGO-076・YGO-103・YGO-077・YGO-080〜YGO-086） |
| M1 の FR のチケットと TC の対応・依存の順 | — | `.ai/roadmap.md` §4 の「M1 の FR のチケット」（YGO-089〜YGO-098・YGO-108〜YGO-125・YGO-131〜YGO-136 の表） |
| M の分け方と、手紙の一続きが通る M・中心の体験の全体がそろう M | — | `.ai/roadmap.md` §4 の段階、ADR-0099・ADR-0097、`.ai/roadmap.md` §4 の「M2 のチケット」の表の下の作る順の文（G-069） |
| 要回答で止まる M・FR があるか | — | `.ai/roadmap.md` §8、ADR-0099 の D6、`.ai/open-questions.md` §2（一覧） |
| M1 の受け入れ条件 | — | `.ai/roadmap.md` §4 の受け入れ条件（A-01〜A-21。A-21 はマスターが実機で確かめる） |
| 取り下げたチケット（状態: done のまま。M1 の達成の確認で別に見る） | — | `.ai/roadmap.md` §4 の「取り下げたチケット」、`.ai/gaps.md` G-085、ADR-0119（D5・D9。取り下げを決めた ADR-0109 を引き継ぐ） |
| M1 の FR ごとのテスト項目（TC）と `scripts/check.sh` の振る舞いのテスト（NFR-063） | — | `.ai/tests/test-plan.md`（TC-066・TC-067・TC-087・TC-088・TC-089・TC-091・TC-098・TC-099・TC-101・TC-104・TC-105・TC-107・TC-108・TC-109・TC-111・TC-112・TC-113・TC-114・TC-115・TC-125・TC-126・TC-127・TC-128・TC-153・TC-157 のシェルのテストは `test/sh/`、結果は `test-results/sh/`）、`.ai/roadmap.md` §4 の受け入れ条件、`.ai/async.md` §7 のテスト、`.ai/environment.md` §4 |
| Android を足せる構成の置き場の確かめ（MVP の後、YGO-215、TC-156） | — | `scripts/checks/app-shell-layout.sh`（テストは `test/sh/test_TC_156_app_shell_layout_check.sh`）、`.ai/app-shell.md` §4・§8 |
| iOS の殻の雛形と署名なしのビルド（MVP の後、YGO-214） | — | `.ai/app-shell.md` §4・§7、`app/ios/`（`project.yml`・`App/`）、`scripts/build.sh`（TC-127 のテストは `test/sh/test_TC_127_build_sh_unsigned.sh`）、`scripts/checks/ios-shell.sh`（TC-128 のテストは `test/sh/test_TC_128_ios_shell_check.sh`）、`.ai/gaps.md` の G-138・G-140、`.ai/environment.md` §3.1、`.ai/tests/test-plan.md` の MC-010・MC-011 |
| 型の検査（G-096、YGO-230、TC-153） | — | `scripts/checks/typecheck.sh`（TC-153 のテストは `test/sh/test_TC_153_typecheck_check.sh`）、`.ai/environment.md` §4.1 の 3、`.ai/gaps.md` の G-096 |
| チケットの形・gaps の表の形・M1 の FR が api・db・async に出ること（G-061、YGO-234、TC-157） | — | `scripts/checks/ticket-form.sh`（TC-157 のテストは `test/sh/test_TC_157_ticket_form_check.sh`）、`.ai/gaps.md` の G-061、`.ai/tickets/YGO-234-g-061-ticket-form-check.md` |
| 要求の原文と区分 | — | `.ai/brief.md`、`.ai/brief-map.md`（表と、`brief.md` の見出しにまだない WAL-01 の段落）、`.ai/requirements.md` §3・§4 |
| ジョブ・定時の処理 | — | `.ai/async.md` §2・§3（配達回の状態と J0、ADR-0094）・§4（審査キューの一意と持ち越し、ADR-0095）・§4（M1 で使うのは J14 の確認が済まない登録と数えの行と期限切れのトークンの削除と、J18 の確認と再設定のメール、ADR-0087・0117） |
| 確認と再設定のメールを web から worker に渡す（J18） | `.ai/diagrams/m1-registration-sequence.md`・`.ai/diagrams/m1-components.md` | `.ai/async.md` §2 の J18 の行・§4 J18・§5・§6、`.ai/db.md` §2 の `auth_tokens`（送る前のトークンと前のアドレスの列）、`.ai/api.md` §2.4・§7 F-02、`.ai/environment.md` §8.1、ADR-0033・0087・0116 の D7・0117 の D7 |
| 使用中のメールアドレスで登録したときの応答と知らせ | `.ai/diagrams/m1-registration-sequence.md`（使用中のメールアドレスの分岐） | `.ai/api.md` §7 F-02 の `POST /api/v1/registrations`・認証の経路、`.ai/async.md` §4 J18（`registration_attempt_notice`）、`.ai/security.md` §3.1、ADR-0080 の D4・0087 の D5・0117 の D8 |
| 認証の表（セッション・ロール・確認と再設定のトークン・TOTP の秘密）・流量の制限の値・確認が済まない登録の期限 | `.ai/diagrams/m1-er.md`・`.ai/diagrams/m1-address-account-states.md` | `.ai/db.md` §2 の `credentials`・`sessions`・`auth_tokens`・`staff_roles`・`rate_limit_buckets`、`.ai/security.md` §2.1・§3.1・§3.2（パスワードの Argon2id の実装とパラメータは ADR-0111）・§3.4（確かめる順番）・§3.5 の規則の表、`.ai/api.md` §5 の 429・§7 F-06、ADR-0087・0088・0116・0117（`sessions` の行は Cookie とトークンのセッション）・0111。期限の比べ方（時計の値を引数で渡す）は `.ai/db.md` §1 の 8・ADR-0112 |
| 退去と保持期間で消すもの（J7・J14 の正本の表） | — | ADR-0091 の退去の表と保持期間の表、`.ai/security.md` §2.4、`.ai/async.md` J7・J14、`.ai/db.md` §4 |
| リストアのあとの消し直し（消去の控えと `erasure.replay`） | — | ADR-0096、`.ai/async.md` §4 `erasure.replay`、`.ai/db.md` §2 の `erasure_log`・§6、`.ai/environment.md` §6.5、`.ai/gaps.md` G-055 |
| マスターに聞くこと・決まったこと | — | `.ai/open-questions.md` §2（一覧）・§3（要回答） |
| CI が緑にならない原因（レポジトリの側の点検） | — | `.ai/ci-survey.md`（YGO-181。CI-01 は CI の機械に PostgreSQL 18 の道具がない。直しは YGO-206）、`.ai/environment.md` §5・§5.1、ADR-0119 |
| 持ち越し・仕分け | — | `.ai/gaps.md`（冒頭: 今の M の行を 1 行 1 チケットで閉じる決まり）、`.ai/triage.md` |
| 進み具合・振り返り | — | `.ai/status.md`、`.ai/retros.md` |
| 環境・秘密・費用 | — | `.ai/environment.md` §3・§4・§8（依存の変更ごとのロックファイルとネットワークの例外は §3.1・§3.2 の 1・§5、ADR-0106。CI の順（`prepare.sh` → `check.sh`）と `check.yml` を入れる人（秘書）は §4.1 の 6・§5、ADR-0119。`check.yml` が満たす形の 4 項目・まだない事実（日付つき）・読み直す人（秘書）と時機は §5、ADR-0119 の D4。マスターに伝える道具の主版の一覧は §5.1 の表。`check.sh` の流れと JUnit XML の出力先は §4.1。C1 の部品のテスト（`*.test.tsx` を jsdom で動かす `vitest.config.ts` の 2 つの project）は §4.1 の 6）、`.ai/roadmap.md` §9・§4 A-07（M0 の環境の約束の受け入れ条件） |
| デプロイの準備（デプロイしない前提） | — | `.ai/deploy/readiness.md`、`.ai/environment.md` §5〜§10、`.ai/roadmap.md` §9 |

## 図（`.ai/diagrams/`）

| ファイル | 種類 | 確かめた M |
|---|---|---|
| `.ai/diagrams/m1-usecases.md` | ユースケース図 | M1 |
| `.ai/diagrams/m1-components.md` | コンポーネント図 | M1 |
| `.ai/diagrams/m1-registration-sequence.md` | シーケンス図（主な流れ） | M1 |
| `.ai/diagrams/m1-address-account-states.md` | 状態遷移図 | M1 |
| `.ai/diagrams/m1-er.md` | ER 図 | M1 |

## テスト（`.ai/tests/`）

- `.ai/tests/test-plan.md` — M1 と M2 の FR ごとのテスト項目書と `scripts/check.sh` の振る舞いのテスト項目（NFR-063。シェルのテストは `test/sh/`、結果は `test-results/sh/`）（TC-001〜TC-155。M2 は TC-129〜TC-155）と MC-001〜MC-011。テストの名前に TC-NNN を入れる）

## デプロイの準備書（`.ai/deploy/`）

- `.ai/deploy/readiness.md` — デプロイしない前提（L0）の準備書（確かめた M: M1。サーバー側の項目の状態と `environment.md` §5〜§9 の節・持ち越しの OQ の対応）

## 画面のデザインのモック（`.ai/design/`）

- `.ai/design/notes.md` — 選んだ案 C 茶の間の朝刊の意図・情報の優先順位・配色・文字と行間・ボタンの配置・レトロの質感・縦書きの紙面・地図の土台の絵・木と紙の素材・住所録の探す欄の見本・レスポンシブの方針・マスターに確かめてもらうこと・M1 の画面ごとのモックの扱い（§5「実装との食い違い」）・出典
- `.ai/design/mock/c-chanoma-newspaper/index.html` — 案 C 茶の間の朝刊: トップ
- `.ai/design/mock/c-chanoma-newspaper/welcome.html` — 案 C: 入口とログイン（M1）
- `.ai/design/mock/c-chanoma-newspaper/register.html` — 案 C: 住所を選んで登録する（M1）
- `.ai/design/mock/c-chanoma-newspaper/map.html` — 案 C: 地図（M1。昭和の下町の地図の土台に印を重ねる・紙の色の見本・地図の記号の凡例）
- `.ai/design/mock/c-chanoma-newspaper/town-map.svg` — 案 C: 地図の土台の絵（家を 1 軒ずつ・道と路地・商店街・川と橋・鉄道と駅・銭湯などの施設と記号。地図と登録で使う）
- `.ai/design/mock/c-chanoma-newspaper/town-street.svg` — 案 C: 街並みの背景の絵（一点透視の昭和の商店街。全画面で使う）
- `.ai/design/mock/c-chanoma-newspaper/town-street-east.svg` — 案 C: 街並みの朝の層（左からの朝日が当たる面）
- `.ai/design/mock/c-chanoma-newspaper/town-street-west.svg` — 案 C: 街並みの夕の層（右からの夕陽が当たる面）
- `.ai/design/mock/c-chanoma-newspaper/town-street-shadow-m.svg` — 案 C: 街並みの朝の影（右へ伸びる）
- `.ai/design/mock/c-chanoma-newspaper/town-street-shadow-e.svg` — 案 C: 街並みの夕の影（左へ伸びる）
- `.ai/design/mock/c-chanoma-newspaper/town-street-windows.svg` — 案 C: 街並みの夜の層（窓と店先の灯り・路面にこぼれる光）
- `.ai/design/mock/c-chanoma-newspaper/town-street-lamps.svg` — 案 C: 街並みの夜の層（街灯・提灯・電球の飾りの光の輪）
- `.ai/design/mock/c-chanoma-newspaper/profile.html` — 案 C: プロフィール（M1）
- `.ai/design/mock/c-chanoma-newspaper/mailbox.html` — 案 C: 郵便受け
- `.ai/design/mock/c-chanoma-newspaper/letter.html` — 案 C: 手紙を読む
- `.ai/design/mock/c-chanoma-newspaper/write.html` — 案 C: 手紙を書く
- `.ai/design/mock/c-chanoma-newspaper/newspaper.html` — 案 C: 朝刊（縦書きの紙面の画像を 4 段の拡大で読む・紙面の文字の版・休刊の見本）
- `.ai/design/mock/c-chanoma-newspaper/newspaper-sheet.svg` — 案 C: 朝刊の紙面の画像（縦書き・5 段組み・紙の質感。トップと郵便受けでも使う）
- `.ai/design/mock/c-chanoma-newspaper/board.html` — 案 C: 町内掲示板
- `.ai/design/mock/c-chanoma-newspaper/address-book.html` — 案 C: 住所録（探す欄の見本 3 案: 和綴じの帳面・桐の索引箱・付箋と虫眼鏡）
- `.ai/design/mock/c-chanoma-newspaper/style.css` — 案 C の CSS

## 文書（`.ai/` の直下）

| ファイル | 中身 |
|---|---|
| `.ai/INDEX.md` | この地図 |
| `.ai/README.md` | `.ai/` の文書の一覧・段階・進め方の決まり（G-086・G-087） |
| `.ai/brief.md` | マスターの構想の原文（変えない） |
| `.ai/brief-map.md` | ブリーフの対応 |
| `.ai/requirements.md` | 要求仕様（FR・NFR） |
| `.ai/features.md` | 機能一覧と優先順位・FR 逆引き |
| `.ai/mvp.md` | MVP の定義 |
| `.ai/roadmap.md` | ロードマップ・M・受け入れ条件 |
| `.ai/architecture.md` | アーキテクチャ（C1〜C13） |
| `.ai/app-shell.md` | WebView の殻の構成（MVP の後、M6・YGO-150 の子 YGO-212） |
| `.ai/db.md` | DB 設計 |
| `.ai/api.md` | API 設計 |
| `.ai/async.md` | 非同期処理（J0〜J18） |
| `.ai/security.md` | セキュリティ設計 |
| `.ai/environment.md` | 開発・検証環境 |
| `.ai/open-questions.md` | 未確定事項（OQ） |
| `.ai/gaps.md` | 持ち越し（G） |
| `.ai/ci-survey.md` | CI が緑にならない原因の調べ（YGO-181） |
| `.ai/triage.md` | 仕分け（K） |
| `.ai/retros.md` | 振り返り |
| `.ai/status.md` | 進捗の写し（秘書が書く） |

## ADR（`.ai/adr/`）

各行の末尾は状態（各ファイルの 3 行目と同じ）。`置き換え（→ NNNN）` のものは、矢印の先を読む。

- `.ai/adr/README.md`
- `.ai/adr/0001-internal-id-separate-from-address.md` — 置き換え（→ 0082）
- `.ai/adr/0002-vacancy-requires-explicit-deletion.md` — 置き換え（→ 0060）
- `.ai/adr/0003-no-auto-update-address-book-on-move.md` — 採用
- `.ai/adr/0004-delivery-schedule-and-limits.md` — 採用
- `.ai/adr/0005-moderation-policy.md` — 採用
- `.ai/adr/0006-letter-encryption-at-rest.md` — 採用
- `.ai/adr/0007-newspaper-deterministic-template.md` — 置き換え（→ 0098）
- `.ai/adr/0008-modular-monolith-two-processes.md` — 置き換え（→ 0100）
- `.ai/adr/0009-typescript-fastify-react.md` — 置き換え（→ 0115）
- `.ai/adr/0010-postgresql-as-db-and-job-queue.md` — 採用
- `.ai/adr/0011-newspaper-template-engine.md` — 採用
- `.ai/adr/0012-assumed-scale.md` — 採用
- `.ai/adr/0013-account-deletion-and-retention.md` — 置き換え（→ 0075）
- `.ai/adr/0014-api-no-immediacy-no-counts.md` — 採用
- `.ai/adr/0015-api-db-batch-boundary.md` — 採用
- `.ai/adr/0016-delivery-run-pipeline-and-tick.md` — 置き換え（→ 0092）
- `.ai/adr/0017-delivery-prepare-then-publish.md` — 採用
- `.ai/adr/0018-authentication-email-password.md` — 置き換え（→ 0080）
- `.ai/adr/0019-server-side-sessions-and-reauth.md` — 置き換え（→ 0081）
- `.ai/adr/0020-staff-roles-and-permission-table.md` — 採用
- `.ai/adr/0021-encryption-key-versioning.md` — 採用
- `.ai/adr/0022-roadmap-stages-and-gates.md` — 置き換え（→ 0099）
- `.ai/adr/0023-dormancy-and-address-reuse-in-stage-3.md` — 置き換え（→ 0062）
- `.ai/adr/0024-matching-not-romance-no-contact-sharing.md` — 採用
- `.ai/adr/0025-delivery-notification-web-push-with-count.md` — 置き換え（→ 0076）
- `.ai/adr/0026-closed-letters-rule-only-moderation.md` — 置き換え（→ 0072）
- `.ai/adr/0027-minors-no-age-restriction.md` — 採用
- `.ai/adr/0028-town-map-static-image-in-mvp.md` — 置き換え（→ 0058）
- `.ai/adr/0029-shop-and-group-accounts-created-by-operators.md` — 置き換え（→ 0067）
- `.ai/adr/0030-open-registration.md` — 採用
- `.ai/adr/0031-llm-service-provisional-selection-and-cost-estimate.md` — 置き換え（→ 0086）
- `.ai/adr/0032-resident-sanctions-deferred-to-master.md` — 採用
- `.ai/adr/0033-email-mock-or-local-smtp-in-test-production-by-approval.md` — 採用
- `.ai/adr/0034-contact-sharing-ban-outside-contacts-in-matching-only.md` — 置き換え（→ 0071）
- `.ai/adr/0035-newspaper-for-all-letters-random-am-pm-separate-notifications.md` — 採用
- `.ai/adr/0036-reported-letters-viewable-by-moderators-protections-not-self-removable.md` — 置き換え（→ 0078）
- `.ai/adr/0037-town-map-shared-monochrome-image.md` — 置き換え（→ 0061）
- `.ai/adr/0038-shops-real-businesses-communities-by-residents.md` — 採用
- `.ai/adr/0039-newspaper-editions-by-group-and-interest-llm-text-server-typesetting.md` — 置き換え（→ 0055）
- `.ai/adr/0040-letters-checked-at-send-sender-confirms-moderator-reviews.md` — 置き換え（→ 0056）
- `.ai/adr/0041-age-self-declared-protections-vary-by-age.md` — 採用
- `.ai/adr/0042-town-map-marks-own-home-candidates-acquaintances.md` — 置き換え（→ 0059）
- `.ai/adr/0043-shops-contract-fee-memo-fictional-shops-vacancy-posters-staff-post.md` — 採用
- `.ai/adr/0044-newspaper-acquaintance-groups-mutual-board-posts-per-resident-images-no-original.md` — 置き換え（→ 0074）
- `.ai/adr/0045-interests-from-past-newspaper-search-notice-no-consent-no-view.md` — 採用
- `.ai/adr/0046-newspaper-no-ai-label-posts-verbatim-llm-text-not-shown-as-residents.md` — 置き換え（→ 0054）
- `.ai/adr/0047-no-age-based-differences-common-rules-for-all.md` — 置き換え（→ 0057）
- `.ai/adr/0048-age-required-immutable-advances-yearly-shown-to-letter-recipients.md` — 置き換え（→ 0073）
- `.ai/adr/0049-letters-only-to-acquaintances-mutual-add-or-board-open-requests-hidden.md` — 置き換え（→ 0065）
- `.ai/adr/0050-fictional-shops-stage-3-vacancy-poster-no-posting-newspaper-tenant-ads.md` — 採用
- `.ai/adr/0051-town-map-acquaintance-marks-all-address-book-entries-definitions-split.md` — 採用
- `.ai/adr/0052-local-dev-and-check-env-opentofu-iac-design-only.md` — 採用
- `.ai/adr/0053-inferred-interests-from-search-cannot-be-stopped.md` — 採用
- `.ai/adr/0054-newspaper-post-articles-llm-headline-only-no-summary.md` — 採用
- `.ai/adr/0055-newspaper-editions-llm-text-server-typesetting-post-articles-headline-only.md` — 採用
- `.ai/adr/0056-letters-reject-tier-and-review-tier.md` — 置き換え（→ 0069）
- `.ai/adr/0057-no-age-differences-same-rules-for-all.md` — 採用
- `.ai/adr/0058-town-map-static-image-occupancy-route-only.md` — 置き換え（→ 0063）
- `.ai/adr/0059-town-map-marks-and-public-occupancy.md` — 置き換え（→ 0064）
- `.ai/adr/0060-dormant-stays-occupied-no-expiry-until-oq-088.md` — 採用
- `.ai/adr/0061-town-map-shared-monochrome-base-image.md` — 採用
- `.ai/adr/0062-stage-3-dormancy-reuse-expiry-by-oq-088.md` — 採用
- `.ai/adr/0063-town-map-static-image-candidate-marks-selectable.md` — 置き換え（→ 0083）
- `.ai/adr/0064-town-map-candidate-marks-selectable-public-occupancy.md` — 置き換え（→ 0084）
- `.ai/adr/0065-letters-acquaintances-only-board-open-per-post.md` — 採用
- `.ai/adr/0066-address-book-adds-stopped-when-not-mutual.md` — 採用
- `.ai/adr/0067-shop-accounts-created-by-operator-cli-only.md` — 採用
- `.ai/adr/0068-clean-up-tools-after-use.md` — 採用
- `.ai/adr/0069-letters-reject-and-review-tiers-real-info.md` — 採用
- `.ai/adr/0070-reject-tier-and-no-emoji-for-all-writes.md` — 採用
- `.ai/adr/0071-outside-contacts-banned-in-all-writes.md` — 採用
- `.ai/adr/0072-closed-letters-reviewed-no-llm-limited-decryption.md` — 採用
- `.ai/adr/0073-age-and-birthday-required-immutable.md` — 置き換え（→ 0093）
- `.ai/adr/0074-newspaper-acquaintance-editions-posts-and-birthdays.md` — 採用
- `.ai/adr/0075-account-deletion-and-retention-keep-delivery-runs.md` — 置き換え（→ 0077）
- `.ai/adr/0076-delivery-notification-web-push-retention-30-days.md` — 採用
- `.ai/adr/0077-letters-purged-after-settling-or-recipient-deletion.md` — 置き換え（→ 0079）
- `.ai/adr/0078-letter-reports-by-recipients-only.md` — 採用
- `.ai/adr/0079-account-erase-credentials-and-sessions-first.md` — 置き換え（→ 0085）
- `.ai/adr/0080-authentication-email-password-api-v1.md` — 採用
- `.ai/adr/0081-server-side-sessions-reauth-api.md` — 置き換え（→ 0090）
- `.ai/adr/0082-internal-id-address-from-candidates-or-vacant.md` — 採用
- `.ai/adr/0083-town-map-static-image-candidate-and-vacant-marks-selectable.md` — 採用
- `.ai/adr/0084-town-map-candidate-and-vacant-marks-selectable-public-occupancy.md` — 採用
- `.ai/adr/0085-account-erase-clears-all-resident-references.md` — 置き換え（→ 0091）
- `.ai/adr/0086-llm-provisional-selection-names-and-prices-published.md` — 採用
- `.ai/adr/0087-unverified-registration-holds-address-24h.md` — 採用
- `.ai/adr/0088-rate-limit-defaults-and-target-routes.md` — 採用
- `.ai/adr/0089-auth-tables-sessions-roles-rate-limits-totp.md` — 置き換え（→ 0101）
- `.ai/adr/0090-server-side-sessions-reauth-rate-limit-order.md` — 置き換え（→ 0116）
- `.ai/adr/0091-erase-and-retention-cover-auth-tables.md` — 採用
- `.ai/adr/0092-delivery-runs-tick-and-failed-runs.md` — 置き換え（→ 0094）
- `.ai/adr/0093-age-birthday-immutable-shown-for-done-runs.md` — 採用
- `.ai/adr/0094-delivery-runs-tick-and-close-retry.md` — 採用
- `.ai/adr/0095-moderation-queue-unique-carry-label.md` — 採用
- `.ai/adr/0096-erasure-replay-redo-erase-from-markers.md` — 採用
- `.ai/adr/0097-milestones-keep-m0-m6-m1-address-account.md` — 採用
- `.ai/adr/0098-newspaper-deterministic-typesetting-holiday.md` — 採用
- `.ai/adr/0099-stages-m0-m6-gates-no-blocking-oqs.md` — 採用
- `.ai/adr/0100-modular-monolith-process-placement.md` — 採用
- `.ai/adr/0101-auth-tables-and-pending-mail-values.md` — 置き換え（→ 0102）
- `.ai/adr/0102-auth-tables-mail-and-registered-email.md` — 置き換え（→ 0117）
- `.ai/adr/0103-first-lockfile-in-dependency-change.md` — 置き換え（→ 0106）
- `.ai/adr/0104-ci-runs-prepare-then-check.md` — 置き換え（→ 0105）
- `.ai/adr/0105-ci-definition-check-in-ygo-070.md` — 置き換え（→ 0109）
- `.ai/adr/0106-lockfile-in-every-dependency-change.md` — 採用
- `.ai/adr/0107-follow-up-job-work-gets-ticket.md` — 置き換え（→ 0108）
- `.ai/adr/0108-gaps-wait-rows-ticket-owners.md` — 置き換え（→ 0109）
- `.ai/adr/0109-ci-definition-by-secretary-check-yml.md` — 置き換え（→ 0118）
- `.ai/adr/0110-address-pool-static-ban-gou-range.md` — 採用
- `.ai/adr/0111-argon2id-via-node-crypto.md` — 採用
- `.ai/adr/0112-db-time-comparison-uses-clock-parameter.md` — 採用
- `.ai/adr/0113-mobile-web-and-native-ready-refactor-in-m1.md` — 採用
- `.ai/adr/0114-phone-width-and-touch-rules.md` — 採用
- `.ai/adr/0115-typescript-fastify-react-webview-app.md` — 採用
- `.ai/adr/0116-sessions-cookie-and-bearer-token-auth.md` — 採用
- `.ai/adr/0117-auth-tables-cookie-and-token-sessions.md` — 採用
- `.ai/adr/0118-ci-definition-owner-and-check-yml-reread.md` — 置き換え（→ 0119）
- `.ai/adr/0119-ci-definition-owner-and-ci-green-check.md` — 採用
- `.ai/adr/0120-req-011-end-to-end-test-by-milestone.md` — 置き換え（→ 0121）
- `.ai/adr/0121-req-011-m6-end-to-end-test-by-milestone.md` — 採用
- `.ai/adr/0122-app-no-native-notification-web-push-only.md` — 採用
- `.ai/adr/0123-cookie-only-csrf-origin-and-header.md` — 採用
- `.ai/adr/0124-trust-proxy-ip-cidr-list.md` — 採用
- `.ai/adr/0125-drop-unused-session-signing-key.md` — 採用

## レビュー（`.ai/reviews/`）

- `.ai/reviews/0001-design-review.md` — 設計のレビュー（R-001〜）
- `.ai/reviews/0002-phase-evaluation-2026-11-25.md` — 段階の評価（2026-11-25）
- `.ai/reviews/0003-phase-evaluation-2026-11-26.md` — 段階の評価（2026-11-26、R-060〜R-064）
- `.ai/reviews/0004-phase-evaluation-2026-11-27.md` — 段階の評価（2026-11-27、R-065〜R-070）
- `.ai/reviews/0005-phase-evaluation-2026-11-28.md` — 段階の評価（2026-11-28、R-071〜R-076）
- `.ai/reviews/0006-phase-evaluation-2026-11-29.md` — 段階の評価（2026-11-29、R-077〜R-078）
- `.ai/reviews/0007-phase-evaluation-2026-11-30.md` — 段階の評価（2026-11-30、R-079）
- `.ai/reviews/0008-phase-evaluation-2026-12-01.md` — 段階の評価（2026-12-01、R-080〜R-082）
- `.ai/reviews/0009-phase-evaluation-2026-12-02.md` — 段階の評価（2026-12-02、R-083〜R-086）
- `.ai/reviews/0010-phase-evaluation-2026-12-04.md` — 段階の評価（2026-12-04、R-087〜R-089）
- `.ai/reviews/0011-phase-evaluation-2026-12-05.md` — 段階の評価（2026-12-05、R-090〜R-094）
- `.ai/reviews/0012-code-review-2026-12-05.md` — コードの見直し（定期の点検・2026-12-05、R-095〜R-097）
- `.ai/reviews/0013-phase-evaluation-2026-12-06.md` — 段階の評価（2026-12-06、R-098〜R-101）
- `.ai/reviews/0014-phase-evaluation-2026-12-08.md` — 段階の評価（2026-12-08、R-102〜R-104）
- `.ai/reviews/0015-phase-evaluation-2026-12-11.md` — 段階の評価（2026-12-11、R-105〜R-108）
- `.ai/reviews/0016-phase-evaluation-2026-12-12.md` — 段階の評価（2026-12-12、R-109）
- `.ai/reviews/0017-phase-evaluation-2026-12-14.md` — 段階の評価（2026-12-14、R-110〜R-111）
- `.ai/reviews/0018-code-review-2026-12-14.md` — コードの見直し（定期の点検・2026-12-14、R-112〜R-113）
- `.ai/reviews/0019-phase-evaluation-2026-12-15.md` — 段階の評価（2026-12-15、R-114）
- `.ai/reviews/0020-phase-evaluation-2026-12-17.md` — 段階の評価（2026-12-17、R-115）
- `.ai/reviews/0021-code-review-2026-12-25.md` — コードの見直し（定期の点検・2026-12-25、R-116〜R-117）
- `.ai/reviews/0022-phase-evaluation-2026-12-29.md` — 段階の評価（2026-12-29、R-118〜R-120）
- `.ai/reviews/0023-phase-evaluation-2026-12-30.md` — 段階の評価（2026-12-30、R-121〜R-122）
- `.ai/reviews/0024-phase-evaluation-2026-12-31.md` — 段階の評価（2026-12-31、R-123）
- `.ai/reviews/0025-code-review-2026-12-31.md` — コードの見直し（定期の点検・2026-12-31、R-124）

## チケット（`.ai/tickets/`）

- `.ai/tickets/YGO-001-features.md`
- `.ai/tickets/YGO-002-open-questions.md`
- `.ai/tickets/YGO-003-architecture.md`
- `.ai/tickets/YGO-004-db.md`
- `.ai/tickets/YGO-005-api.md`
- `.ai/tickets/YGO-006-async.md`
- `.ai/tickets/YGO-007-security.md`
- `.ai/tickets/YGO-008-roadmap.md`
- `.ai/tickets/YGO-009-environment.md`
- `.ai/tickets/YGO-010-design-review.md`
- `.ai/tickets/YGO-011-vacancy-definition.md`
- `.ai/tickets/YGO-012-keep-delivery-runs.md`
- `.ai/tickets/YGO-013-purge-settled-letters.md`
- `.ai/tickets/YGO-014-letter-reports-recipients-only.md`
- `.ai/tickets/YGO-015-erase-credentials-and-sessions.md`
- `.ai/tickets/YGO-016-auth-endpoints.md`
- `.ai/tickets/YGO-017-remove-cross-doc-proposals.md`
- `.ai/tickets/YGO-018-erase-all-resident-references.md`
- `.ai/tickets/YGO-019-write-delivery-run-finished-at.md`
- `.ai/tickets/YGO-020-prepared-at-and-carry-over.md`
- `.ai/tickets/YGO-021-mvp-definition.md`
- `.ai/tickets/YGO-022-brief-map.md`
- `.ai/tickets/YGO-023-vendor-names-redaction.md`
- `.ai/tickets/YGO-024-m1-scope-line.md`
- `.ai/tickets/YGO-025-vendor-names-published.md`
- `.ai/tickets/YGO-026-index-and-m1-diagrams.md`
- `.ai/tickets/YGO-027-m1-k-items.md`
- `.ai/tickets/YGO-028-mvp-status-confirmed.md`
- `.ai/tickets/YGO-029-fr-094-api-db-async.md`
- `.ai/tickets/YGO-030-oq-092-vendor-names-precedence.md`
- `.ai/tickets/YGO-031-delivery-run-failed.md`
- `.ai/tickets/YGO-032-close-retry-pending-letters.md`
- `.ai/tickets/YGO-033-moderation-queue-unique.md`
- `.ai/tickets/YGO-034-erasure-replay-redo.md`
- `.ai/tickets/YGO-035-milestone-split.md`
- `.ai/tickets/YGO-036-retro-heading-wording.md`
- `.ai/tickets/YGO-037-profile-probe-t05.md`
- `.ai/tickets/YGO-038-general-rate-limit-routes.md`
- `.ai/tickets/YGO-039-totp-secret-collected-items.md`
- `.ai/tickets/YGO-040-requirements-rows-adr.md`
- `.ai/tickets/YGO-041-oq-020-llm-text-adr-0055.md`
- `.ai/tickets/YGO-042-adr-0022-d6-no-blockers.md`
- `.ai/tickets/YGO-043-m1-gaps-ticket-per-row.md`
- `.ai/tickets/YGO-044-r-055-vendor-names-precedence-confirmed.md`
- `.ai/tickets/YGO-045-g-009-m0-env-promises-a-07.md`
- `.ai/tickets/YGO-046-g-010-d-rows-decision-adr.md`
- `.ai/tickets/YGO-047-g-011-req-5-1-points-to-oq.md`
- `.ai/tickets/YGO-048-g-012-oq-headings-match-table.md`
- `.ai/tickets/YGO-049-g-013-adr-0100-process-placement.md`
- `.ai/tickets/YGO-050-g-014-architecture-inferred-tags.md`
- `.ai/tickets/YGO-051-r-060-registration-mail-job.md`
- `.ai/tickets/YGO-052-r-061-registered-email-response.md`
- `.ai/tickets/YGO-053-r-062-mvp-stale-adr-refs.md`
- `.ai/tickets/YGO-054-g-048-fr-094-mapping-confirmed.md`
- `.ai/tickets/YGO-055-g-049-mail-job-confirmed.md`
- `.ai/tickets/YGO-056-g-051-registered-email-201-confirmed.md`
- `.ai/tickets/YGO-057-g-065-unverified-hold-24h-confirmed.md`
- `.ai/tickets/YGO-058-g-068-requirements-adr-aligned-confirmed.md`
- `.ai/tickets/YGO-059-index-complete-no-broken-links.md`
- `.ai/tickets/YGO-060-diagrams-fr-adr-m-lines.md`
- `.ai/tickets/YGO-061-m1-test-plan.md`
- `.ai/tickets/YGO-062-m1-test-harness.md`
- `.ai/tickets/YGO-063-k-018-first-lockfile-procedure.md`
- `.ai/tickets/YGO-064-triage-9-no-open-k.md`
- `.ai/tickets/YGO-065-m1-resident-address-schema.md`
- `.ai/tickets/YGO-066-k-019-ci-prepare-then-check.md`
- `.ai/tickets/YGO-067-triage-10-no-open-k.md`
- `.ai/tickets/YGO-068-g-077-deploy-readiness.md`
- `.ai/tickets/YGO-069-g-078-tool-versions-list.md`
- `.ai/tickets/YGO-070-g-079-ci-prepare-step.md`
- `.ai/tickets/YGO-071-r-066-m1-fr-ticket-order.md`
- `.ai/tickets/YGO-072-r-067-check-fails-tests-without-package-json.md`
- `.ai/tickets/YGO-073-r-068-split-ygo-065.md`
- `.ai/tickets/YGO-074-r-070-m0-parts-as-m1-tickets.md`
- `.ai/tickets/YGO-075-adr-0106-lockfile-per-dependency-change.md`
- `.ai/tickets/YGO-076-check-throwaway-postgresql.md`
- `.ai/tickets/YGO-077-m1-resident-auth-tables.md`
- `.ai/tickets/YGO-078-m1-package-json-lockfile-vitest.md`
- `.ai/tickets/YGO-079-roadmap-milestone-lines.md`
- `.ai/tickets/YGO-080-m1-replaceable-clock.md`
- `.ai/tickets/YGO-081-m1-jobs-queue-enqueue.md`
- `.ai/tickets/YGO-082-m1-env-loading-mail-adapter.md`
- `.ai/tickets/YGO-083-m1-mock-mail-adapter.md`
- `.ai/tickets/YGO-084-m1-worker-job-runner.md`
- `.ai/tickets/YGO-085-m1-keyprovider-fake-keys.md`
- `.ai/tickets/YGO-086-m1-pg-boss-dependency.md`
- `.ai/tickets/YGO-087-r-075-retros-ygo-078-repeats.md`
- `.ai/tickets/YGO-088-g-080-job-command-permissions.md`
- `.ai/tickets/YGO-089-m1-fr-002-address-pool.md`
- `.ai/tickets/YGO-090-m1-fr-010-candidates-and-registration.md`
- `.ai/tickets/YGO-091-m1-fr-007-exclude-vacant-addresses.md`
- `.ai/tickets/YGO-092-m1-fr-010-expired-unverified-registrations.md`
- `.ai/tickets/YGO-093-m1-rate-limiter.md`
- `.ai/tickets/YGO-094-m1-fr-091-registration-accept.md`
- `.ai/tickets/YGO-095-m1-fr-092-login.md`
- `.ai/tickets/YGO-096-m1-j18-verification-mail.md`
- `.ai/tickets/YGO-097-m1-fr-091-email-verification.md`
- `.ai/tickets/YGO-098-m1-fr-001-verified-registration.md`
- `.ai/tickets/YGO-099-k-020-gaps-wait-rows-tickets.md`
- `.ai/tickets/YGO-100-g-081-replace-k-021-adr-withdraw-ygo-070.md`
- `.ai/tickets/YGO-101-g-079-record-check-yml-prepare-step.md`
- `.ai/tickets/YGO-102-k-021-ci-definition-owner-adr-0109.md`
- `.ai/tickets/YGO-103-m1-addresses-tenancies-tc-005.md`
- `.ai/tickets/YGO-104-g-084-withdraw-ygo-102.md`
- `.ai/tickets/YGO-105-r-080-cut-m1-fr-tickets.md`
- `.ai/tickets/YGO-106-r-081-component-tc-for-config-test.md`
- `.ai/tickets/YGO-107-r-082-client-foundation-tickets.md`
- `.ai/tickets/YGO-108-m1-fr-002-registration-400.md`
- `.ai/tickets/YGO-109-m1-fr-003-concurrent-registration-409.md`
- `.ai/tickets/YGO-110-m1-fr-008-009-profile-nickname.md`
- `.ai/tickets/YGO-111-m1-fr-124-emoji-check.md`
- `.ai/tickets/YGO-112-m1-fr-094-no-age-restriction.md`
- `.ai/tickets/YGO-113-m1-fr-113-127-age-birthday-registration.md`
- `.ai/tickets/YGO-114-m1-fr-113-127-age-immutable-hidden.md`
- `.ai/tickets/YGO-115-m1-fr-098-session-cookie-reauth-logout.md`
- `.ai/tickets/YGO-116-m1-fr-100-session-list-revoke.md`
- `.ai/tickets/YGO-117-m1-fr-115-occupancy-api.md`
- `.ai/tickets/YGO-118-m1-fr-103-114-map-base-layout.md`
- `.ai/tickets/YGO-119-m1-fr-092-password-policy-hash.md`
- `.ai/tickets/YGO-120-m1-fr-092-resend-and-reset-request.md`
- `.ai/tickets/YGO-121-m1-fr-092-password-reset-complete.md`
- `.ai/tickets/YGO-122-m1-fr-092-registration-email-in-use.md`
- `.ai/tickets/YGO-123-m1-fr-092-j18-job-checks.md`
- `.ai/tickets/YGO-124-m1-fr-092-change-email-password.md`
- `.ai/tickets/YGO-125-m1-fr-092-rate-limit-rules-j14.md`
- `.ai/tickets/YGO-126-r-083-merged-tickets-left-open.md`
- `.ai/tickets/YGO-127-r-084-implement-ygo-091-before-094.md`
- `.ai/tickets/YGO-128-r-085-tickets-for-m1-gaps-rows.md`
- `.ai/tickets/YGO-129-g-085-withdrawn-tickets-list.md`
- `.ai/tickets/YGO-130-g-091-tc-017-auth-tokens.md`
- `.ai/tickets/YGO-131-m1-client-component-test-tools.md`
- `.ai/tickets/YGO-132-m1-tc-044-map-component.md`
- `.ai/tickets/YGO-133-m1-tc-051-map-after-move-in.md`
- `.ai/tickets/YGO-134-m1-tc-052-053-055-registration-marks.md`
- `.ai/tickets/YGO-135-m1-tc-054-065-registration-409-birthday.md`
- `.ai/tickets/YGO-136-m1-tc-062-profile-input-no-emoji.md`
- `.ai/tickets/YGO-137-candidates-rate-limit.md`
- `.ai/tickets/YGO-138-email-hmac-both-versions.md`
- `.ai/tickets/YGO-139-rate-limit-before-body-parse.md`
- `.ai/tickets/YGO-140-config-refuse-foreign-secrets.md`
- `.ai/tickets/YGO-141-registration-attempt-notice.md`
- `.ai/tickets/YGO-142-retention-purge-skip-failing-row.md`
- `.ai/tickets/YGO-143-g-099-check-open-prerequisites.md`
- `.ai/tickets/YGO-144-r-087-refuse-foreign-secrets-tc-072.md`
- `.ai/tickets/YGO-145-r-088-roadmap-rows-139-140-142.md`
- `.ai/tickets/YGO-146-r-089-ygo-122-notice-text-and-retro.md`
- `.ai/tickets/YGO-147-m1-ticket-dependency-cycles.md`
- `.ai/tickets/YGO-148-g-100-check-ticket-dependency-sections.md`
- `.ai/tickets/YGO-149-mvp-scope-mobile-web-native-ready.md`
- `.ai/tickets/YGO-150-after-mvp-ios-webview-app.md`
- `.ai/tickets/YGO-151-r-090-k-022-cut-ygo-149-children.md`
- `.ai/tickets/YGO-152-r-091-ygo-149-scope-as-fr.md`
- `.ai/tickets/YGO-153-r-092-wal-01-into-adr.md`
- `.ai/tickets/YGO-154-r-093-ygo-149-kind-and-acceptance.md`
- `.ai/tickets/YGO-155-m1-ygo-149-family-dependency-cycle.md`
- `.ai/tickets/YGO-156-g-101-check-m1-open-tickets-have-rows.md`
- `.ai/tickets/YGO-157-ygo-149-e-token-auth.md`
- `.ai/tickets/YGO-158-ygo-149-f-client-module.md`
- `.ai/tickets/YGO-159-ygo-149-g-api-contract-version.md`
- `.ai/tickets/YGO-160-ygo-149-h-responsive-touch.md`
- `.ai/tickets/YGO-161-m1-ygo-149-family-remaining-cycle.md`
- `.ai/tickets/YGO-162-ygo-149-a-mvp-scope-text.md`
- `.ai/tickets/YGO-163-g-103-ygo-149-b-mvp-acceptance.md`
- `.ai/tickets/YGO-164-ygo-149-c-replace-adr-0009-webview.md`
- `.ai/tickets/YGO-165-ygo-149-d-replace-adr-0090-token-auth.md`
- `.ai/tickets/YGO-166-r-098-ygo-161-retro-and-cycle-check.md`
- `.ai/tickets/YGO-167-r-099-g-102-fr-128-131-mapping-rows.md`
- `.ai/tickets/YGO-168-g-079-reread-check-yml-prepare-step.md`
- `.ai/tickets/YGO-169-g-109-client-entry-and-dev-client.md`
- `.ai/tickets/YGO-170-g-110-check-vite-build.md`
- `.ai/tickets/YGO-171-r-102-g-103-mvp-status-line.md`
- `.ai/tickets/YGO-172-r-104-tc-096-after-ygo-159.md`
- `.ai/tickets/YGO-173-r-105-mock-to-m1-screens.md`
- `.ai/tickets/YGO-174-r-108-retros-after-1208.md`
- `.ai/tickets/YGO-175-g-112-ygo-150-m-line.md`
- `.ai/tickets/YGO-176-g-118-mvp-status-line-no-date.md`
- `.ai/tickets/YGO-177-g-115-register-screen-mock.md`
- `.ai/tickets/YGO-178-g-115-map-screen-mock.md`
- `.ai/tickets/YGO-179-r-110-retros-after-1212.md`
- `.ai/tickets/YGO-180-g-122-check-yml-wait-to-m2.md`
- `.ai/tickets/YGO-181-ci-green-cause-survey.md`
- `.ai/tickets/YGO-182-g-125-tc-029-email-unique-race-test.md`
- `.ai/tickets/YGO-183-retros-after-1214.md`
- `.ai/tickets/YGO-184-g-126-req-fr-and-tc.md`
- `.ai/tickets/YGO-185-g-127-req-fr-and-tc.md`
- `.ai/tickets/YGO-186-g-128-req-fr-and-tc.md`
- `.ai/tickets/YGO-187-g-126-tc-105-project-name-check.md`
- `.ai/tickets/YGO-188-g-126-tc-106-end-to-end-test.md`
- `.ai/tickets/YGO-189-g-126-tc-107-brief-map-check.md`
- `.ai/tickets/YGO-190-g-126-tc-108-fr-feature-stage-check.md`
- `.ai/tickets/YGO-191-g-126-tc-109-open-questions-check.md`
- `.ai/tickets/YGO-192-g-126-tc-110-m1-design-docs-test.md`
- `.ai/tickets/YGO-193-g-129-req-011-spec-review.md`
- `.ai/tickets/YGO-194-g-127-tc-111-roadmap-check.md`
- `.ai/tickets/YGO-195-g-127-tc-112-fix-script-runs-check.md`
- `.ai/tickets/YGO-196-g-127-tc-113-open-questions-scope-check.md`
- `.ai/tickets/YGO-197-g-127-tc-114-retro-script-check.md`
- `.ai/tickets/YGO-198-g-127-tc-115-requirements-form-check.md`
- `.ai/tickets/YGO-199-g-127-tc-116-feature-stage-mvp-check.md`
- `.ai/tickets/YGO-200-g-128-tc-117-open-questions-table-check.md`
- `.ai/tickets/YGO-201-g-128-tc-118-architecture-check.md`
- `.ai/tickets/YGO-202-g-128-tc-119-db-policy-check.md`
- `.ai/tickets/YGO-203-g-128-tc-120-api-policy-check.md`
- `.ai/tickets/YGO-204-g-128-tc-121-async-jobs-check.md`
- `.ai/tickets/YGO-205-g-128-tc-122-roadmap-placement-check.md`
- `.ai/tickets/YGO-206-ci-postgresql-server-tools.md`
- `.ai/tickets/YGO-207-adr-0052-replace-ci-tools.md`
- `.ai/tickets/YGO-208-mvp-adr-0052-reference.md`
- `.ai/tickets/YGO-209-m1-gaps-rows-tickets.md`
- `.ai/tickets/YGO-210-g-136-tc-106-test-note-adr.md`
- `.ai/tickets/YGO-211-g-137-checks-runner-line.md`
- `.ai/tickets/YGO-212-app-shell-design.md`
- `.ai/tickets/YGO-213-capacitor-tooling.md`
- `.ai/tickets/YGO-214-ios-shell-unsigned-build.md`
- `.ai/tickets/YGO-215-android-ready-layout-check.md`
- `.ai/tickets/YGO-216-ios-simulator-master-check.md`
- `.ai/tickets/YGO-217-app-notification-means.md`
- `.ai/tickets/YGO-218-xcode-master-prep.md`
- `.ai/tickets/YGO-219-m2-test-plan-rows.md`
- `.ai/tickets/YGO-220-m2-cross-parent.md`
- `.ai/tickets/YGO-221-m2-f09-address-book-parent.md`
- `.ai/tickets/YGO-222-m2-f04-letters-parent.md`
- `.ai/tickets/YGO-223-m2-f19-map-parent.md`
- `.ai/tickets/YGO-224-g-093-csrf-origin-hook.md`
- `.ai/tickets/YGO-225-g-105-resident-rate-limit-shared.md`
- `.ai/tickets/YGO-226-g-106-ip-rate-limit-shared.md`
- `.ai/tickets/YGO-227-g-104-email-hmac-condition.md`
- `.ai/tickets/YGO-228-g-124-transaction-helper.md`
- `.ai/tickets/YGO-229-g-107-adr-reference-notes.md`
- `.ai/tickets/YGO-230-g-096-tsc-check.md`
- `.ai/tickets/YGO-231-g-088-entry-schema-queues.md`
- `.ai/tickets/YGO-232-g-090-trust-proxy.md`
- `.ai/tickets/YGO-233-g-094-session-signing-key.md`
- `.ai/tickets/YGO-234-g-061-ticket-form-check.md`
- `.ai/tickets/YGO-235-g-092-kind-line-eleven-tickets.md`
- `.ai/tickets/YGO-236-g-062-open-questions-reorganize.md`
- `.ai/tickets/YGO-237-g-015-oq-classification-text.md`
- `.ai/tickets/YGO-238-g-063-old-tickets-m-line.md`
- `.ai/tickets/YGO-239-g-017-adr-reference-list.md`
- `.ai/tickets/YGO-240-g-019-api-id-principle.md`
- `.ai/tickets/YGO-241-g-020-api-nfr-004-row.md`
- `.ai/tickets/YGO-242-g-025-nfr-041-wording.md`
- `.ai/tickets/YGO-243-g-026-nfr-048-jst.md`
- `.ai/tickets/YGO-244-g-069-m2-m3-build-order.md`
- `.ai/tickets/YGO-245-g-086-process-fixed-code-reading.md`
- `.ai/tickets/YGO-246-g-087-process-open-dependency-stop.md`
- `.ai/tickets/YGO-247-g-117-ygo-150-form.md`
- `.ai/tickets/YGO-248-g-119-design-notes-m2-leftovers.md`
- `.ai/tickets/YGO-249-g-114-time-of-day-light-fr.md`
- `.ai/tickets/YGO-250-g-131-tc-106-m2-section.md`
- `.ai/tickets/YGO-251-g-121-mvp-date-line.md`
- `.ai/tickets/YGO-252-g-059-adr-acquainted-time.md`
- `.ai/tickets/YGO-253-m2-f09-address-book-add-list-delete.md`
- `.ai/tickets/YGO-254-m2-f09-add-same-response-daily-20.md`
- `.ai/tickets/YGO-255-m2-f09-address-change.md`
- `.ai/tickets/YGO-256-m2-f09-memo.md`
- `.ai/tickets/YGO-257-m2-f09-search.md`
- `.ai/tickets/YGO-258-m2-f09-add-suspension.md`
- `.ai/tickets/YGO-259-m2-f09-screen-list.md`
- `.ai/tickets/YGO-260-m2-f09-screen-add-search.md`
- `.ai/tickets/YGO-261-g-003-fr-adr-refs.md`
- `.ai/tickets/YGO-262-g-056-recipient-state-decision.md`
- `.ai/tickets/YGO-263-g-060-address-string-decision.md`
- `.ai/tickets/YGO-264-m2-f04-body-encryption-part.md`
- `.ai/tickets/YGO-265-m2-f04-post-letter.md`
- `.ai/tickets/YGO-266-m2-f04-sent-list.md`
- `.ai/tickets/YGO-267-m2-f04-hold-until-next-delivery.md`
- `.ai/tickets/YGO-268-m2-f04-body-emoji-check.md`
- `.ai/tickets/YGO-269-g-070-send-limit-fr.md`
- `.ai/tickets/YGO-270-m2-f04-daily-20-letters.md`
- `.ai/tickets/YGO-271-m2-f04-screen-write-letter.md`
- `.ai/tickets/YGO-272-m2-f19-map-acquaintance-mark.md`
- `.ai/tickets/YGO-273-m2-master-device-check.md`
- `.ai/tickets/YGO-274-m2-f04-screen-sent-list.md`
- `.ai/tickets/YGO-275-merge-leftovers.md`
- `.ai/tickets/YGO-276-merge-leftovers.md`
- `.ai/tickets/YGO-277-readme-upkeep.md`
- `.ai/tickets/YGO-278-r-124-log-level-doc.md`
