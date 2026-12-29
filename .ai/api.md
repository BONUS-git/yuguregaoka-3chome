# API 設計方針

- 状態: 草案
- 日付: 2026-11-19
- 根拠: brief・requirements・features・architecture・db
- チケット: YGO-005
- 関連 ADR: 0003〜0006・0010〜0012・0014・0015・0041・0060・0069・0070・0071・0072・0076・0078・0080・0082・0087・0088・0091・0098・0100・0115・0116

---

## §1 原則

1. **即時性を持ち込まない**（P-1、FR-014、FR-030）[explicit]
   - WebSocket、SSE、ロングポーリングは作らない。
   - 「新着があるか」を問い合わせるエンドポイントも作らない。
   - 住民がアプリを開いたときに郵便受けを取りに行く形にする。
   - 配達の通知（OQ-002・OQ-042 → 決定、ADR-0076・ADR-0035）は、worker（J15）が新聞の通知を配達回の公開のあとに、手紙の通知を受取人の手紙の時刻のあとに送る。API からは通知を送らない。
   - 郵便受けは、配達回が `done` で、かつ `visible_at` を過ぎた項目だけを返す（手紙は午前・午後の受取人ごとの時刻から、新聞は 07:00 / 17:00 から。ADR-0035）。受取人ごとの時刻は返さない。
     API が受けるのは、通知の購読の登録と削除だけ（§7 F-05）。

2. **数値の評価を返さない**（P-2、FR-017、FR-038、FR-044、FR-055）[explicit]
   - 返さないもの: 既読フラグ、未読件数、総件数、閲覧数、反応数、住所録への登録数、1 日の上限の残り回数。
   - 配達完了の通知に載せる郵便の件数は、通知の中身にだけ載せる。API の応答には載せない（ADR-0076 の D5）。

3. **同期で返すのは「受け付けた」まで**（ADR-0004、ADR-0100）[inferred]
   - 配達・審査・組版は worker が定時に行う。API は受付の状態（pending / awaiting_review）まで。
   - 例外として、手紙は投函のときに API がルール表の手紙の項目に 2 段で当てる（LLM は使わない）。`reject` の段に当たったら保存せずに 422 `letter_rejected` を返す。`review` の段だけに当たったら保存せずに 422 を返し、送った人が確認を頼んだときだけ `held` で保存する（OQ-052・OQ-076 → 決定、ADR-0069）。
   - 手紙のほかの書き込みも、書いたときに API がルール表の `reject` の段に当て、当たれば保存せずに 422 `content_rejected` を返す（LLM は使わない。OQ-087 → 決定、ADR-0070）。

4. **外に出さない ID は `resident_id` と居住記録の ID だけ**（ADR-0082、db.md §3）[assumed]
   - 応答・経路のパス・エラーの `details` に、住民の内部 ID（`residents.id` と、それを指す `resident_id`・`sender_id`・`author_id`・`owner_id`・`blocker_id`・`blocked_id` などの列の値）と居住記録の ID（`tenancies.id`・`registered_tenancy_id`）を出さない。住民は住所の文字列で示す。
   - 資源の ID（手紙・郵便受けの行・版・投稿・住所録のエントリ・通報・ブロック・セッションなどの UUID）は、その資源を指すために出してよい（例: `GET /api/v1/sessions` の `id`、ADR-0116 の D3）。
   - 要求で住民を指すときは住所の文字列で指す（手紙の宛先（§7 F-04）・ブロックの相手（§7 F-08））。住所を見せない相手だけは、住所録のエントリの ID（`address_book_entry_id`）で指す（ADR-0065 の D12）。

5. **API の経路で LLM を呼ばない**（NFR-011）[explicit]
   - 認可やポリシーの判断に LLM を使わない。

---

## §2 API・DB・バッチの責務の分け方

### §2.1 3 者の責務の表

| | 行うこと | 行わないこと |
|---|---|---|
| **API（web、C2 → C3）** | 認証、認可（本人のものか・ロール）、入力の検証（JSON Schema）、上限の確認（2,000 字・1,000 字・1 日 20 通・1 日 5 件・住所録の追加の 1 日 20 件）、手紙の投函のときの知り合いの確認（ADR-0065）とルール表の照合（暗号化の前、LLM なし。ADR-0069）、全ての書き込みの絵文字の検査と手紙のほかの書き込みの `reject` の段の照合（ADR-0070）、受付の状態での保存、配達済みの物の読み出し、手紙の復号（本人に返すときと、通報された手紙・確認待ちの手紙をモデレーターに 1 通だけ返すときだけ。ADR-0072・ADR-0069）、確認待ちの手紙へのモデレーターの操作（`approve` で `pending` に・`reject` で `blocked` に）、すぐに実行するジョブの投入（ID だけを同じトランザクションで積む） | 配達、審査（手紙の投函のときの照合を除く）、LLM の呼び出し、組版、画像の加工、時刻で決まる状態の変更、配達先の決定（転送・差し戻し・ブロックによる抑止）、物理削除の実行 |
| **DB（C7）** | 正本、一意の制約（配達・組版の冪等性）、外部キー、状態の値の制約、ジョブのキュー | 業務ロジックをトリガーやストアドプロシージャに置くこと [assumed]。理由: C3 に集めてテストしやすくするため（NFR-061） |
| **バッチ（worker、C4 → C3）** | JST の cron で動く処理（締め切り、審査、組版、配達、休眠の判定、保持期間による削除）と、すぐに実行するジョブ（退去時の消去、組み直し、確認と再設定のメールの送信 J18） | HTTP の受け付け、住民の権限での操作（システムの権限で動く） |

### §2.2 状態を誰が動かすかの表

db.md §4 の状態遷移に合わせる。

| 対象 | API が動かす | worker が動かす |
|---|---|---|
| `letters` | `pending`、`held`（確認を頼まれた手紙）、モデレーターの操作による `held` → `pending` / `blocked`（ADR-0069） | `scheduled`、`delivered`、`suppressed`、`returned`。J7 による退去した送り手の届いていない手紙（`pending`・`scheduled`・`held`・`blocked`・`returned`・`suppressed`）の削除。J14 による `blocked`（`decided_at` から 30 日）・`returned`・`suppressed`（`settled_at` から 30 日）と、`settled_at` から 30 日を過ぎて受取人全員が削除した `delivered` の削除（ADR-0091） |
| `board_posts` | `awaiting_review`、本人または管理者による `deleted` | `approved`、`rejected`、`published` |
| `mailbox_items` | `deleted_at`（FR-099） | 作成。J14 が手紙を消すときの、その手紙の行の削除（ADR-0091 の D3）。J7 による、退去した受取人の行の削除（ADR-0091 の退去の表） |
| `delivery_runs` | `pending` の行の作成のみ | それ以降のすべての遷移 |
| `newspapers`、`newspaper_editions`、`newspaper_items`、`newspaper_articles`、`external_news_items`、`moderation_queue` | — | すべて |
| `resident_interests` | 本人の登録・設定による作成と削除（ADR-0039） | 退去（J7）での削除 |
| `inferred_interests`（段階 2） | 過去の新聞の検索（`GET /api/v1/newspapers?q=`）で興味に当たったときの作成・`last_matched_at` の更新・5 つを超えるときの置き換え（ADR-0045） | 最後に当たってから 30 日を過ぎた行の削除（J14）・退去（J7）での削除 |
| `interest_categories` | —（運用者の CLI が保つ） | — |
| `reports` | 作成（手紙は、受取人が自分の郵便受けの行で通報したときだけ、ADR-0078 の D8）、管理者の操作による `closed` / `dismissed` | — |
| `moderation_actions` | 管理者の操作で作成（通報された手紙・確認待ちの手紙を見たときの `view_letter` と、確認待ちの手紙の `approve` / `reject` を含む、ADR-0072・ADR-0069） | — |
| `addresses.status` | 登録時の `active`、ログイン時の `dormant → active`（段階 3） | `dormant`、`vacant_*`（MVP は J7 の `vacant_deleted` だけ。ほかは段階 3、ADR-0062） |
| `residents` | `deleted_at`（退去の受付） | 物理削除 |

### §2.3 締め切りの境目

- API は共有の関数 `nextDeliveryRun(now)` で配達回 ID を決める。
- `delivery_runs` の行がなければ `INSERT … ON CONFLICT DO NOTHING`（`status=pending`）で作る。
- 同じトランザクションの中でその行を `FOR SHARE` で読み、`pending` でなければ次の便の配達回にする。
- 締め切り処理は `status=running` に更新するので、共有ロックの解放を待つ。こうして、締め切った配達回に書き込みが紛れ込まないようにする [inferred]。詳しくは async.md に引き継ぐ。

### §2.4 同期でやること・非同期でやることの流れ

**F-04 手紙の投函**
1. API: 宛先住所と本文の形式を確かめ（本文に絵文字があれば何も保存せずに `400`（`validation_failed`）、ADR-0069 の D13）、宛先が送る人の知り合いかを確かめる（ADR-0065 の D5。ブロックは見ない）
   - 知り合いでない（住所がない・空き家・どちらも足していない・片方だけ足している・投稿から足したエントリの投稿がオープンの掲載中でなくなった）→ 何も保存せずに `422`（`not_acquainted`）を返す。1 日の上限に数えず、本文はルール表に当てない
2. API: 暗号化の前に、本文をルール表の手紙の項目（スパム・外部リンク・成人向けの言葉・本当の情報（本当の居住地・本当の年齢・街の外の連絡先））に、`reject` の段 → `review` の段の順に当てる（ADR-0069 の D10。平文はメモリの中だけ。LLM は使わない）
   - `reject` の段に当たる → `request_review` があってもなくても、何も保存せずに `422`（`letter_rejected`）を返す。web は送れないことの決まった文面を出す
   - `review` の段だけに当たり、`request_review` がない → 何も保存せずに `422`（`letter_needs_review`）を返す。web はポップアップで y / n を聞く（n なら何もしない）
   - `review` の段だけに当たり、`request_review: true` → 本文を暗号化し、`held` 状態で保存する（`delivery_run_id` は NULL、`matched_rule_id`・`rule_version` を書く）。`202` と `{id}` を返す
   - 当たらない → 3 へ
3. API: 本文を暗号化し、`pending` 状態で `letters` に保存する（`rule_version` を書く）。同じトランザクションで `nextDeliveryRun` を呼び `delivery_runs` 行を冪等に作る（§2.3）
4. API: `202` と `{id, delivery_run_id}` を返す
5. worker: 締め切り時刻に `scheduled` → 公開の時刻（07:00 / 17:00）に `delivered` / `suppressed` / `returned` に遷移させる。受取人の郵便受けに見えるのは、その受取人の手紙の時刻（午前 08:00〜11:50・午後 18:00〜20:50 の枠、ADR-0035）を過ぎてから。worker は手紙を照合し直さない（ADR-0069 の D3）
6. `held` の手紙: モデレーターが `approve` すると、API が `pending` にして `nextDeliveryRun` の配達回に入れ（§2.3 の手順）、5 に進む。`reject` すると `blocked` になる（§7 F-08）

**F-07 掲示板の投稿**
1. API: 本文（1,000 字以内・絵文字があれば何も保存せずに `400`（`validation_failed`））を検証する（ADR-0070 の D2）
2. API: 本文をルール表の `reject` の段の規則（`external_link`・`adult_words`・`real_info`）に当てる（LLM は使わない）。当たれば何も保存せずに `422`（`content_rejected`）を返す。1 日の上限に数えない（ADR-0070 の D3）
3. API: 当たらなければ `awaiting_review` 状態で `board_posts` に保存し、`202` と `{id}` を返す
4. worker: 締め切り処理でモデレーション（J2。ルール表 → LLM → 人）→ `approved` / `rejected` → 配達時に `published`

**手紙のほかの書き込み**（ADR-0070。OQ-087 → 決定、2026-11-22）: ニックネームと自己紹介（`PATCH /api/v1/me`）・住所録のメモ（`POST` / `PATCH /api/v1/address-book`）・通報の理由（`POST /api/v1/reports`）も、掲示板の投稿の 1・2 と同じ順に確かめる（認証の 401 → 流量の制限の 429 `rate_limited`（本文を読む前、security.md §3.5）→ 形式と絵文字の 400 → `reject` の段の 422 `content_rejected` → 暦日の上限のある経路だけ上限の 429）。`PATCH /api/v1/me` には暦日の上限がない（§7 F-02）。
当たらなければそのまま保存する（`review` の段は当てない `[assumed]`）。422 では何も変えない（新しい行を作らず、保存済みの値も変えない）。保存済みの値はルール表の版が上がっても当て直さない（ADR-0070 の D5）。
検索語（`GET /api/v1/address-book?q=`・段階 2 の `GET /api/v1/newspapers?q=`）は絵文字だけを確かめ（400）、`reject` の段には当てない。

**F-02 確認と再設定のメール**（登録・確認のメールの送り直し・パスワードの再設定の依頼・メールアドレスの変更の要求と確認、async.md §4 J18）
1. API: 要求を処理するのと同じトランザクションで、送るときだけ（§7 F-02 の各行の条件）トークンを作り、`auth_tokens` の行（`token_hash` は鍵付きのハッシュ、ADR-0117 の D6）と、暗号化したトークンの列 `mail_token_*`（ADR-0117 の D7）を書き、J18 `mail.send` を `{kind, auth_token_id}` で積む（トークンとメールアドレスはペイロードに入れない、security.md T-03）
   登録のメールアドレスが使用中なら、行を作らず（住所を押さえず）、J18 を `kind = registration_attempt_notice`・`{kind, resident_id}` で積む（ADR-0117 の D8）
2. API: 送るか送らないか・メールアドレスが使用中かによらず、同じ状態コードと本文を返す（201・202、ADR-0080 の D4）
3. worker: J18 がトークンとメールアドレスを復号してリンクのメールを送り（M1 はモックのメール、ADR-0033）、`mail_token_*` を NULL にする。期限（確認は登録から 24 時間、ADR-0087）を過ぎていれば送らない
4. メールアドレスの変更の確認（`POST /api/v1/email-verifications` に `email_change` のトークン）: API は `used_at` と `credentials` の新しいアドレスを書くのと同じトランザクションで、前のアドレスを暗号化して `old_email_*` に書き、J18（`kind = email_change_notice`）を積む。worker は前のアドレスに変わったことを知らせ、`old_email_*` を NULL にする（ADR-0116 の D7）

**退去（DELETE /me）**
1. API: 再認証を確かめ（直近 10 分以内でなければ 401 `reauthentication_required` で何も変えない、ADR-0116 の D5）、1 つのトランザクションで、`residents.deleted_at` を設定し、その住民の有効なセッションをすべて無効にし（`sessions.invalidated_at`）、その通知の購読を消し、`account.erase` ジョブを積む（ADR-0091 の D7）。セッションと認証情報の行はここでは消さない
2. API: `202` を返す
3. worker: `account.erase` ジョブを受け取り、最初の手順で通知の購読の残り・セッションの行すべて・認証情報（`credentials`）の行をこの順に消して `erasure_log` に記録し（ADR-0091 の D8）、そのあと ADR-0091 の表に従い消去・組み直しを行う

### §2.5 コードの置き場所

- ルートのハンドラは薄くする: 解析 → 認証 → C3 のサービスを呼ぶ → エラーの対応付け。
- 本人のものかの確認と、クエリを本人の分に絞ること（`WHERE owner_id = $me` など）は、C3 のサービスの関数で必ず行う。
- worker も同じ C3 を使う（ADR-0100）。

---

## §3 API の形

- HTTPS と JSON、資源ごとの区切り、接頭辞は `/api/v1` [assumed]。
- スキーマは Fastify の JSON Schema で、型はクライアントと共有する（ADR-0115）。

**契約の版**（FR-131、ADR-0113 の D1）
- この文書が API の契約の正本で、版は次の 1 つ。
- 契約の版: `1.0`
- 版の形は `<主版>.<副版>` `[assumed]`。主版は経路の接頭辞 `/api/v<主版>` とそろえる（今は `/api/v1`）。
- 契約（§7 の経路のメソッド・パス・要求と応答の項目）を変える変更は、同じ変更で版を上げ、クライアントのモジュールの版（`src/client/api/contract.ts` の `API_CONTRACT_VERSION`）もそろえる。互換を壊す変更は主版と経路の接頭辞を上げ、それ以外は副版を上げる `[assumed]`。
- 契約に、Cookie だけの状態を変える要求の守りのヘッダ（`Origin`・`X-Requested-With`。§4・ADR-0123 の D5）は含めない `[assumed]`。これは認証の方式の約束で、§7 の経路のメソッド・パス・要求と応答の項目ではないため、版は上げない。
- クライアントのモジュールは、§7 の経路の表にある経路だけを呼び、本文を送る経路では、その行の「本文のキーは …。」に挙げたキーの外を送らない（TC-096）。

**時刻**
- ISO 8601 の `+09:00` で返し、JST だけに対応する（OQ-034、NFR-048）。例外は `GET /api/v1/sessions` の時刻だけで、UTC の ISO 8601 で返す（利用者の画面には JST に直して見せる `[assumed]`）。
- メッセージは日本語のみ（NFR-047）。
- 受取人に見せるのは「書いた時刻」ではなく配達回（例: `2026-11-19-morning`）[inferred]。

**キャッシュ**
- 住民の情報には `Cache-Control: no-store` を付ける。

---

## §4 認証と権限の確認の位置

- 認証は Fastify の onRequest のフック（本文を読む前）で行い、流量の制限（security.md §3.5）はそのすぐあとに数える。方式はメールアドレス＋パスワード（ADR-0080、OQ-028 は決定）。
  セッションはサーバー側に持ち、複数の端末で同時に持てる（ADR-0116、OQ-036 は決定）。詳細は security.md §3。
- 認証の要る経路は、`__Host-session` Cookie か、要求のヘッダ `Authorization: Bearer <トークン>`（ブラウザの外の WebView のアプリから、FR-130）のどちらかで認証する。どちらも同じ `sessions` の行に結び付き、期限・取り消し・再認証・流量の制限は同じ（ADR-0116 の D1・D10・D11）。次の要求は、本文を読む前にどれも 401 `unauthenticated` で断り、何も変えず流量の制限に数えない（ADR-0116 の D9）: トークンの形が違う・知らない・期限切れ・取り消し済み、`Authorization` と `__Host-session` Cookie が両方ある、トークンでの要求で `Origin` が要求の `Host` と同じ起点でない（`Origin: null` を含む）。トークンだけで `Origin` がないか同じ起点の要求は、状態を変える要求でも通し、独自ヘッダを求めない。ヘッダの形と起点の比べ方の細部は security.md §3.5 の CSRF。
- **Cookie だけで認証して状態を変える要求**（`GET`・`HEAD`・`OPTIONS` 以外で `requireSession` を持つ経路）は、`Origin` が要求の `Host` と同じ起点で、独自ヘッダ `X-Requested-With` があるときだけ通す。`Origin` がない・同じ起点でない（`null`・`http`・別のホスト）・独自ヘッダがない（空白だけも同じ）要求は、本文を読む前に 401 `unauthenticated` で断り、DB を引かず・何も変えず・流量の制限に数えない（ADR-0123）。クライアントはこの経路を Cookie で呼ぶとき `X-Requested-With: XMLHttpRequest` を付ける。トークンの要求・読む要求・認証なしの経路には当てない。
- 認証なしで呼べるのは次の 10 だけ（NFR-014）: 住所の候補、入居の一覧（`GET /api/v1/addresses/occupancy`。登録の前にもいつでも見せるため。住所と `occupied` だけを返し、セッションの有無で応答を変えない、ADR-0084 の D10・D15）、登録、ログイン、トークンの発行（`POST /api/v1/session-tokens`、ADR-0116 の D8）、興味の一覧（登録の画面で選ぶため。一覧だけを返し、住民の情報と件数は返さない、ADR-0039）、メールの確認の完了（`POST /api/v1/email-verifications`）、確認のメールの送り直し（`POST /api/v1/email-verification-requests`）、パスワードの再設定の依頼（`POST /api/v1/password-reset-requests`）、再設定の完了（`POST /api/v1/password-resets`）。
  認証の経路は、どれもアカウントがあるか・確認が済んでいるかを状態コードと応答の本文で明かさない（ADR-0080 の D4〜D7、§7 F-02）。
- 再認証が要る 6 つの操作（§7 F-02 の再認証）は、直近 10 分以内に再認証していなければ 401 `reauthentication_required` を返し、何も変えない（ADR-0116 の D5）。
- 本人のものかの確認は C3 で行う。本人のものでないときや存在しないときは `404` を返し、存在するかどうかを明かさない [inferred]。
  例外は手紙の通報（`POST /api/v1/reports` の `mailbox_item_id`）で、本人の行でないときや存在しないときも、受け付けたときと同じ `202` を返して何も保存しない（§7 F-08、ADR-0078 の D10）。
- `/api/v1/admin/*` はロールで確認する。ロールは住民とモデレーターの 2 つで、admin 経路はモデレーターだけが呼べる（ADR-0020、security.md §4、OQ-031 は決定）。`403` を返すのは admin 経路のときだけ。
  admin 経路は、二要素認証を済ませたセッションだけが呼べ、済ませていなければ `403`（ADR-0116 の D6）。ただし手紙を返す経路と確認待ちの手紙への操作（`GET /api/v1/admin/reports/{id}/letter`・`GET /api/v1/admin/held-letters/{id}`・`POST /api/v1/admin/held-letters/{id}/actions`）は、§7 F-08 の条件のとおり `404`。
- ブロックの判断は API ではしない。送った人にブロックを気づかれないよう、送信は受け付け、配達のときに `suppressed` にする（db.md §3）。
  投函のときの知り合いの判定（ADR-0065 の D2・D5・D7）と、住所録の `acquainted` でもブロックを見ない（ブロックで 422 や `acquainted` が変わると、ブロックが分かるため。security.md T-06）。
  - architecture.md C2 の入力の検証にあるのは、ブロックの登録の受け付けで、手紙を送るときにはブロックを見ない。

---

## §5 エラーの形

```json
{ "error": { "code": "...", "message": "日本語のメッセージ", "details": {} } }
```

| 状態コード | code |
|---|---|
| 400 | `validation_failed`、`body_too_long`、`token_invalid`（メールの確認・パスワードの再設定のトークンが違う・切れた・使った。どれかは区別しない、ADR-0080 の D6・D7） |
| 401 | `unauthenticated`（ログインの失敗も、メールアドレスがない・パスワードが違う・確認が済んでいない・二要素認証のコードが違う、のどれも同じ、ADR-0080 の D5。認証の要る経路で、セッションがない・切れた・取り消した・退去を受け付けた住民のときも、ログインの失敗とは別の 1 つの本文で同じ code `[assumed]`。Cookie だけの状態を変える要求で `Origin`・独自ヘッダの検査に当たったときも同じ本文、ADR-0123）、`second_factor_required`（二要素認証を有効にしたモデレーターが、正しいパスワードを `totp_code` なしで送った。セッションは作らない、ADR-0116 の D6）、`reauthentication_required`（再認証が要る操作で、直近 10 分以内に再認証していない。何も変えていない、ADR-0116 の D5）、`reauthentication_failed`（再認証のパスワードが違う。セッションは残す、ADR-0116 の D5） |
| 403 | `forbidden`（admin 経路のみ。モデレーターでない・二要素認証を済ませていないセッション、ADR-0116 の D6） |
| 404 | `not_found` |
| 409 | `conflict`（登録で選んだ住所を割り当てられない。行のある住所と、同じ住所を同時に選んだ登録の負けた側を分けない、ADR-0082 の D3。ほかに二要素認証を有効にしたあとの作り直しなど） |
| 422 | `letter_needs_review`（手紙がルール表の手紙の項目の `review` の段だけに当たった。何も保存していない。当たった規則・理由は返さない、ADR-0069 の D4）、`letter_rejected`（手紙が `reject` の段に当たった。`request_review` があっても確認に回さない。何も保存していない。規則の ID・種類・段・本文の位置は返さない、ADR-0069 の D11）、`content_rejected`（手紙のほかの書き込み（掲示板の投稿・ニックネームと自己紹介・住所録のメモ・通報の理由。段階 3 の商店街の発信・マッチングの自由記述）が `reject` の段に当たった。何も保存せず、何も変えていない。規則の ID・種類・段・入力の位置は返さない、ADR-0070 の D3）、`not_acquainted`（手紙の宛先が送る人の知り合いでない。何も保存していない。住所がない・空き家・どちらも足していない・片方だけ足している・投稿から足したエントリの投稿がオープンの掲載中でなくなった、のどれも同じ決まった文面、ADR-0065 の D5・D7） |
| 429 | `daily_limit_reached`（手紙・投稿・住所録の追加の JST の暦日ごとの上限）、`add_suspended`（相互にならない住所録の追加の停止。追加と住所を変える `PATCH` だけ。割合・件数・残り・解除の時刻は返さない、ADR-0066 の D2）、`rate_limited`（流量の制限。対象の経路・数える主体・値は security.md §3.5 の規則の表（ADR-0088）: 登録の要求・ログイン試行とトークンの発行（合わせて数える、ADR-0116 の D11）・再認証の試行・パスワード再設定の依頼と完了・確認メールの送り直しと確認の完了・メールアドレスの変更（ADR-0116 の D7）・入居の一覧と候補（IP ごと、ADR-0084 の D18）・通報・ブロック・プロフィール・住所録の検索と、表にないすべての経路の既定（300 回／5 分）。手紙の `letter_needs_review` と `letter_rejected` とほかの書き込みの `content_rejected` を合わせた流量の制限（値は OQ-065）も同じ code。ADR-0030・ADR-0069 の D7・ADR-0070 の D4）。どれも残りの数・解除までの時間・`Retry-After` は返さない |
| 500 | `internal` |
| 503 | `unavailable` |

既定の流量の制限（表にない経路を合わせて 300 回／5 分、security.md §3.5）は、規則の表にない `/api/v1/*` のすべての経路に当たるので、どの経路も 429 `rate_limited` を返しうる。§7 の表の状態コードに 429 を書くのは、個別の規則か 1 日の上限がある経路（ADR-0088 の D2）と、M1 で既定の行で住民ごとに合わせて数える 6 つの経路（`GET /api/v1/me`・`PATCH /api/v1/me`・`PUT /api/v1/me/password`・`DELETE /api/v1/sessions/current`・`GET /api/v1/sessions`・`DELETE /api/v1/sessions/{id}`、security.md §3.5）。

スタックトレースと、`resident_id`・居住記録の ID は返さない（§1 の 4）。

---

## §6 ページング

- カーソル方式。`?cursor=&limit=`、limit は既定 20・最大 50 [assumed]。
- 応答は `{ items, next_cursor }` で、総件数は返さない。
- 並びは決定的にし、人気の順は使わない。
  - 郵便受け: 配達回の新しい順 → 新聞 → 手紙 → id
  - 掲示板: 掲載された配達回の新しい順 → `created_at` → id
- 1 日の上限の数え方: JST の暦日ごとに数え、住民ごとに `pg_advisory_xact_lock` で直列にする [assumed]。
  住所録の追加は、消しても減らない `address_book_daily_counts`（`db.md` §2）で数え、住所を変える `PATCH /api/v1/address-book/{id}` も数える（ADR-0065 の D4）。
  同じロックの中で、今日を含む直近 7 日（JST の暦日）の数えの合計 N と、`counted_at` がその 7 日に入り今互いに足しているエントリの数 M を求め、N ≥ 100 かつ M < N × 2% なら 429 `add_suspended` を返す [assumed]（ADR-0066 の D1）。
  確かめる順番は、400 の検査 → `add_suspended` → `daily_limit_reached`（ADR-0066 の D2）。

---

## §7 MVP の機能ごとのエンドポイントの概略（F-01〜F-09・F-19）

### F-01 架空の住所・プロフィール

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/addresses/candidates` | 住所の候補（OQ-022、ADR-0082 の D3）。MVP では使われたことのない住所だけを返す。応答は `{"candidates": [{"address": "…"}]}` で、使われたことのない住所から重複なく無作為に 5 件 `[assumed]`（残りが 5 件より少なければあるだけ）。件数の項目は持たず、`Cache-Control: no-store`。空き家の再割り当ては段階 3（ADR-0062）。住民は候補か、地図の空き家の印（§7 F-19）から住所を選ぶ。入居の一覧と合わせた IP ごとの流量の制限を超えると 429（`rate_limited`、security.md §3.5、ADR-0088） | 200, 429 | FR-002, FR-003, FR-010, ADR-0088 |
| `GET` | `/api/v1/profiles/{address}` | 住所・ニックネーム・自己紹介だけを返す。空き家も存在しない住所も 404。今の年齢（`age`）は、下の見せる条件を満たすときだけ返し、満たさないときは項目そのものを返さない（`null` も返さない）（ADR-0093 の D4）。誕生日（`birthday`）は、見る住民が誰でも返さない（本人の誕生日は `GET /me` だけが返す。ADR-0093 の D4）。住民ごとの流量の制限を超えると 429（`rate_limited`、security.md §3.5、ADR-0088）。確かめる順は、本文を読む前に認証（セッションがなければ `GET /me` と同じ本文の 401 `unauthenticated`）→ 住民ごとの流量の制限（429。404 になる要求も数える）→ 住所 `[assumed]`。プールにない・解釈できない住所（長さによらない）・`addresses` に行がない住所・空き家（`status` が `active`・`dormant` でない）・今の居住記録がない住所・退去を受け付けた住民・メールアドレスの確認が済んでいない登録の住所は、どれも 1 つの定数の本文の 404（`not_found`）`[assumed]`。本人の住所も 200。200 の本文は `{address, nickname, bio}`（未設定は `null`）で、200 も 404 も `Cache-Control: no-store` `[assumed]` | 200, 401, 404, 429 | FR-008, FR-113, FR-127, ADR-0093, ADR-0088 |

年齢の見せる条件（ADR-0093 の D4。OQ-064 → 決定、2026-11-20）: 見る住民がプロフィールの住民本人でないとき、次をすべて満たすときだけ `age` を返す。
(a) 見る住民の `mailbox_items`（`kind = 'letter'`、行の配達回（`delivery_run_id`）が `done`、`visible_at` を過ぎたもの、`deleted_at IS NULL` の行だけ。郵便受けに出る行と同じ条件で、`failed` の回の行は数えない、ADR-0094 の D7）に、プロフィールの住民が送った手紙が 1 通以上ある。見る住民が郵便受けから削除した手紙は数えない（FR-099・ADR-0091）。
(b) その手紙の `created_at` が、プロフィールの住民の今の居住記録（`tenancies.is_current`）の `started_at` 以後である（引っ越す前の手紙では見せない、ADR-0003）。
(c) 見る住民が、プロフィールの住民をブロックしていない。
プロフィールの住民が見る住民をブロックしても、`age` の有無は変えない（ブロックを気づかせない、security.md T-06・ADR-0015）。
条件に当たるかで状態コードと応答の形を変えない（`age` の有無だけが変わる）。見せるかどうかの住民の設定は置かない。

`GET /profiles/{address}` が空き家と存在しない住所を同じ 404 にし、ログインを求めることは変えない。入居の有無は入居の一覧（§7 F-19）で誰にでも分かるので、この 404 は入居を隠すためではなく、プロフィールのない住所を同じ形で返すためのもの（ADR-0084 の D16）。

### F-02 アカウント

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `POST` | `/api/v1/registrations` | 住所の選択と認証情報の登録。本文のキーは `address`・`email`・`password`・`age`・`birthday`・任意の `interests`。`password` は 12 文字以上・1,024 文字以下（コードポイントで数える）で、漏えいの辞書の語（NFKC にそろえて小文字にした形で比べる）でないこと。ない・文字列でない・短い・長い・辞書にある、はどれも同じ 400（`validation_failed`）で理由を分けない（security.md §3.2、FR-092）。住所は提示した候補かどうかを確かめない。住所のプールの静的な定義にない・解釈できない住所は 400（`validation_failed`）。その段階で割り当てられない住所（MVP では `addresses` に行のある住所）と、同じ住所を同時に選んで一意制約で負けた登録は、どちらも同じ 409（`conflict`）で何も作らない。割り当ての前に、要求の住所か要求のメールアドレスに当たる、確認が済まないまま 24 時間を過ぎた登録を同じトランザクションで消す（ADR-0087 の D5）。流量の制限を超えると 429（`rate_limited`、security.md §3.5）（ADR-0082 の D3）。開放式で、招待トークン・紹介者は受け取らない（ADR-0030）。任意で `interests`（興味の一覧の `key` を 5 つまで）を受け取り、`source = 'registration'` で保存する。一覧にない値・上限を超えた数は 400（`validation_failed`）（ADR-0039）。`age`（整数、0〜999）を必須で受け取る。ない・整数でない・範囲の外は 400（`validation_failed`）（ADR-0093 の D1）。`birthday`（文字列 `MM-DD`、月・日とも 2 桁。例: `04-01`）を必須で受け取る。ない・文字列でない・形が違う（`4-1`・`""` など）・暦にない月日（`13-01`・`02-30` など）は 400（`validation_failed`）。`02-29` は受け付ける。確かめない（架空でよい）（ADR-0093 の D5）。年齢で登録を断らない（`age` の範囲の外の 400 のほかに年齢の条件はない）。年齢確認・本人確認の書類・保護者の同意・年を含む生年月日の項目は受け取らない（ADR-0027 の D1・D2、ADR-0041 の D2・D4）。新しい登録の 201 では、同じトランザクションで確認のトークンを作り、確認のメールのジョブ J18 `mail.send`（`kind = email_verification`）を積む（async.md §4 J18）。400・409・429 では積まない。**使用中のメールアドレス**（要求のメールアドレスの `email_hmac` が、確認が済んだ住民か、確認が済まず登録から 24 時間を過ぎていない登録に当たる）でも、新しい登録と同じ 201 と同じ本文を返し、メールアドレスが使われているかを応答から分からないようにする（ADR-0080 の D4）。このときは住所の割り当てを戻し（その要求で押さえた住所を残さない。どの行も作らない）、J18 `mail.send`（`kind = registration_attempt_notice`、`{kind, resident_id}`）だけを積んで、そのアドレスにだけ「すでに登録に使われている」知らせを送る。同じメールアドレスの同時の登録に `credentials.email_hmac` の UNIQUE で負けたときも、巻き戻してから別のトランザクションで知らせを積み、同じ 201。確かめる順番は 429 → 400 → パスワードのハッシュ（どちらでも計算する）→ 期限切れの登録の削除 → 住所（409）→ メールアドレス。429 は本文を読む前に確かめ、JSON として読めない本文・JSON でない `Content-Type` の要求も数える（超えていれば 429、超えていなければ 400）（ADR-0116 の D5・ADR-0088 の D3）。201 の本文はどちらも `{"status": "accepted"}` `[assumed]` で、住所・ID・`Set-Cookie` を返さない。期限切れの確認が済まない登録は先に消すので当たらない（ADR-0087 の D5）（ADR-0117 の D8） | 201, 400, 409, 429 | FR-001, FR-010, FR-091, FR-092, FR-094, FR-109, FR-113, FR-127, ADR-0082, ADR-0027, ADR-0030, ADR-0039, ADR-0041, ADR-0093, ADR-0087, ADR-0088, ADR-0080, ADR-0117 |
| `POST` | `/api/v1/email-verifications` | メールの確認を済ませる（確認のメールのトークンを受け取る）。メールアドレスの変更の確認にも使う。認証なし。本文は `{"token": "<リンクのトークン>"}` `[assumed]`。`token` が文字列でなければ 400（`validation_failed`）。トークンが違う・切れた・使ったは 400（`token_invalid`）。登録の確認のトークンは登録から 24 時間で切れる（ADR-0087 の D2）。メールアドレスの変更の確認が通ったときは、同じトランザクションで前のアドレスを暗号化して `auth_tokens.old_email_encrypted` に書き、J18 `mail.send`（`kind = email_change_notice`）を積む（ADR-0116 の D7・ADR-0117 の D7、async.md §4 J18） | 204, 400, 429 | FR-091, FR-092, ADR-0080, ADR-0087 |
| `POST` | `/api/v1/email-verification-requests` | 確認のメールを送り直す（メールアドレスを受け取る）。認証なし。確認が済んでいない登録があってもなくても同じ 202。登録から 24 時間を過ぎた登録には送らない（期限は延びない、ADR-0087 の D2）。送るときは同じトランザクションで新しいトークンを作り（前のまだ使っていないトークンは消す）、J18 `mail.send`（`kind = email_verification`）を積む（async.md §4 J18）。本文は `{"email": "<アドレス>"}` `[assumed]`（ほかのキーは見ない）。確かめる順は、本文を読む前に IP ごとの流量の制限（429。JSON として読めない本文も数える）→ 本文に空白でない `email` の文字列があればメールアドレスごとの流量の制限（429。大文字と小文字は同じに数える、security.md §3.5）→ 本文の形（オブジェクトでない・`email` が文字列でない・254 文字を超える・`<空白と @ でない文字>@<空白と @ でない文字>` の形でないは 400 `validation_failed`）`[assumed]`。202 の本文は `{"status":"accepted"}`（`Cache-Control: no-store`、`Set-Cookie` なし）で、再設定の依頼と同じ `[assumed]`。かかる時間はそろえない（送るときだけ行の削除・作成と J18 の積み込みが走る）。IP ごと 10 回・メールアドレスごと 3 回／1 時間の流量の制限で、時間による探りの回数が限られるため（security.md §3.1）`[assumed]` | 202, 400, 429 | FR-091, FR-092, ADR-0080, ADR-0087 |
| `POST` | `/api/v1/sessions` | ログイン（`email`・`password`・任意の `totp_code`）。認証なし。確かめる順は、本文を読む前に IP ごとの流量の制限（429。JSON として読めない本文も数える）→ 本文に空白でない `email` の文字列があればメールアドレスごとの流量の制限（429。`email` の文字列がない要求ではこの規則を数えない、security.md §3.5）→ 本文の形（オブジェクトでない・`email` か `password` が文字列でない・`email` が空白だけは 400 `validation_failed`）→ 認証 `[assumed]`。失敗はどれも同じ本文の 401（`unauthenticated`）で、アドレスがない・パスワードが違う・確認が済んでいない・退去を受け付けた住民を分けない。メールアドレスの HMAC は鍵輪の新旧の版で作り (版, 値) の組で引く（db.md §2）。通れば 200 `{"status":"authenticated"}`（`Cache-Control: no-store`。住民 ID・住所・メールアドレスは返さない）と `Set-Cookie`（security.md §3.3）を返し、1 つのトランザクションで `sessions` の行と `residents.last_login_at` を書く `[assumed]`。二要素認証を有効にしたモデレーターが `totp_code` なしで正しいパスワードを送れば 401（`second_factor_required`） | 200, 400, 401, 429 | FR-092, FR-098, ADR-0080, ADR-0116 |
| `POST` | `/api/v1/session-tokens` | トークンの発行（ブラウザの外の WebView のアプリのため、FR-130）。認証なし。本文（`email`・`password`・任意の `totp_code`）・確かめる順・失敗の応答（400 `validation_failed`・401 `unauthenticated`・401 `second_factor_required`・429 `rate_limited`）はログイン（`POST /api/v1/sessions`）と同じ。流量の制限はログインと同じ規則・同じ窓で合わせて数える（メールアドレスごと 10 回／15 分・IP ごと 50 回／15 分、security.md §3.5、ADR-0116 の D11）。通れば 1 つのトランザクションで `sessions` の行（`token_hash` は値の SHA-256、`reauthenticated_at` は今）と `residents.last_login_at` を書き、200 `{"token":"<値>"}`（`Cache-Control: no-store`。`Set-Cookie`・住民 ID・住所・メールアドレスは返さない）。値（32 バイトの乱数の base64url）を返すのはこの応答だけで、以後は `Authorization: Bearer <値>` で送る（ADR-0116 の D8） | 200, 400, 401, 429 | FR-130, FR-098, ADR-0116 |
| `DELETE` | `/api/v1/sessions/current` | ログアウト（今のセッションの行を消す。同じ住民のほかのセッションは残す）。Cookie でもトークンでも呼べる。確かめる順は、認証（401 `unauthenticated`。行は消さない）→ 既定の流量の制限（住民ごと、security.md §3.5 の既定の行。429 で行は残す）→ 行を消す。204（`Cache-Control: no-store`）。Cookie の要求には Cookie を消す `Set-Cookie`（値は空・`Max-Age=0`・ほかの属性はログインと同じ、security.md §3.3）`[assumed]` を返し、トークンの要求には `Set-Cookie` を返さない（ADR-0116 の D10） | 204, 401, 429 | FR-098, FR-130, ADR-0116 |
| `GET` | `/api/v1/sessions` | 自分の有効なセッション（`invalidated_at` がなく `expires_at` が今より後）の一覧。確かめる順は、認証（401 `unauthenticated`。数えない）→ 既定の流量の制限（住民ごと、security.md §3.5 の表にない経路の行で、表にないほかの経路と合わせて数える。429 `rate_limited`）→ 本処理。200（`Cache-Control: no-store`）で本文は `{"sessions":[{"id","created_at","last_seen_at","current"}]}` だけ（Cookie とトークンのセッションを分けずに返す。`id` は `sessions.id` で、Cookie・トークンの値とも `token_hash` とも別の識別子。時刻は UTC の ISO 8601。並びは `created_at` の新しい順 `[assumed]`。`current` は今のセッションだけ `true`。件数は返さない） | 200, 401, 429 | FR-100, ADR-0116 |
| `DELETE` | `/api/v1/sessions/{id}` | 自分のセッションを 1 つ取り消す（行を消す）。再認証は求めない。確かめる順は、認証（401 `unauthenticated`。数えない）→ 既定の流量の制限（住民ごと、security.md §3.5 の表にない経路の行で、表にないほかの経路と合わせて数える。429 `rate_limited` で行は残す）→ 本処理（`id` の形（ハイフンつきの UUID でなければ DB を引かずに 404。大文字と小文字は問わない `[assumed]`）→ 行を消す）。ほかの住民の `id`・存在しない `id`・期限が切れた行の `id` は、形の違う `id` と同じ本文の 404（`not_found`）`[assumed]`。どれでも行は消さない。204（`Cache-Control: no-store`）。今のセッションを指せばログアウトと同じで、Cookie の要求には Cookie を消す `Set-Cookie` も返す（トークンの要求には返さない） | 204, 401, 404, 429 | FR-100, ADR-0116 |
| `POST` | `/api/v1/sessions/current/reauthentication` | 再認証（`password`）。確かめる順は、本文を読む前に認証（401 `unauthenticated`。流量の制限に数えない）→ 住民ごとの流量の制限（10 回／15 分、429。読めない本文・400 になる要求も数える）→ 本文の形（オブジェクトでない・`password` が文字列でないは 400 `validation_failed`）→ パスワード `[assumed]`。違えば 401（`reauthentication_failed`）でセッションは残す。正しければ `sessions.reauthenticated_at` を書いて 204（`Cache-Control: no-store`） | 204, 400, 401, 429 | FR-098, ADR-0116 |
| `POST` | `/api/v1/password-reset-requests` | パスワードの再設定を依頼する（メールアドレスを受け取る）。認証なし。住民がいてもいなくても同じ 202。確認が済んだ住民がいるときだけ、同じトランザクションで再設定のトークン（期限は発行から 30 分、ADR-0080 の D2。前のまだ使っていない再設定のトークンは消す `[assumed]`、async.md §4 J18 の冪等性）を作り、J18 `mail.send`（`kind = password_reset`）を積む（ADR-0080 の D7、async.md §4 J18）。本文・確かめる順・202 の本文・かかる時間をそろえないことは確認のメールの送り直し（`POST /api/v1/email-verification-requests`）と同じ `[assumed]` | 202, 400, 429 | FR-092, ADR-0080 |
| `POST` | `/api/v1/password-resets` | パスワードの再設定を済ませる（トークンと新しいパスワード）。認証なし。本文は `{"token": "<リンクのトークン>", "password": "<新しいパスワード>"}` `[assumed]`（ほかのキーは見ない）。確かめる順は、本文を読む前に IP ごとの流量の制限（20 回／1 時間、429 `rate_limited`。JSON として読めない本文・400 になる要求も数える、security.md §3.5）→ 本文の形（オブジェクトでない・`token` か `password` が文字列でないは 400 `validation_failed`）→ 新しいパスワードの規則（security.md §3.2 の `checkPassword`。合わなければ 400 `validation_failed` で、トークンは使わない）→ `token` が空か 256 文字を超えるなら DB を引かずに 400 `token_invalid` → トークン `[assumed]`。トークンが違う・切れた（発行から 30 分。ちょうど 30 分は切れている、ADR-0080 の D2）・使った・退去を受け付けた住民のトークンは、どれも同じ本文の 400（`token_invalid`）で何も変えない。通れば 1 つのトランザクションでトークンを使用済みにし、パスワードのハッシュ（ADR-0111）を書き換え、その住民のセッションの行をすべて消す（ADR-0116 の D4）。同じトークンが同時に来ても通るのは片方だけ。204（`Cache-Control: no-store`、本文と `Set-Cookie` なし） | 204, 400, 429 | FR-092, ADR-0080, ADR-0088, ADR-0116 |
| `PUT` | `/api/v1/me/password` | パスワードを変える。再認証が要る。本文は `{"password": "<新しいパスワード>"}` `[assumed]`。確かめる順は 認証 → 流量の制限（表にない経路の既定の行、security.md §3.5）→ 再認証 → 本文（ADR-0116 の D5）。`password` が文字列でない・規則（security.md §3.2 の `checkPassword`）に合わないは 400 `validation_failed`。変えたら 204（本文なし）で、同じトランザクションで今のセッションのほかのセッションの行をすべて消す | 204, 400, 401, 429 | FR-092, ADR-0116 |
| `PUT` | `/api/v1/me/email` | メールアドレスを変える。再認証が要る。本文は `{"email": "<新しいアドレス>"}` `[assumed]` で、形が違えば 400 `validation_failed`。確かめる順は 認証 → 流量の制限 → 再認証 → 本文（ADR-0116 の D5）。202 の本文は `{"status": "accepted"}` `[assumed]`。新しいアドレスに確認のメールを送り、確認が済むまで今のアドレスのまま。新しいアドレスをほかの住民が使っていても同じ 202。流量の制限を超えたら 429 `rate_limited` で、メールは送らない（security.md §3.5）。新しいアドレスをほかの住民が使っていないときだけ、同じトランザクションで変更の確認のトークン（`auth_tokens.new_email_encrypted` に新しいアドレス）を作り、J18 `mail.send`（`kind = email_change`）を積む（ADR-0116 の D7、async.md §4 J18） | 202, 400, 401, 429 | FR-092, ADR-0116 |
| `POST` | `/api/v1/me/second-factor` | 二要素認証（TOTP）の秘密を作り、1 度だけ返す（モデレーターだけ。ほかは 404）。再認証が要る。有効にしたあとは 409（`conflict`） | 201, 401, 404, 409 | NFR-019, ADR-0116 |
| `POST` | `/api/v1/me/second-factor/confirmation` | `totp_code` で二要素認証を有効にし、今のセッションを二要素認証を済ませたものにする。違えば 400（`validation_failed`） | 204, 400, 404 | NFR-019, ADR-0116 |
| `GET` | `/api/v1/me` | 自分のプロフィールを返す。`__Host-session` Cookie か `Authorization: Bearer` のトークンのセッションで本人を引く（§4 の onRequest のフック、db.md §2 sessions の認証の確かめ。トークンの断る条件は §4・ADR-0116 の D9）。セッションがない・形が違う・切れた・取り消した・退去を受け付けた住民と、今の居住記録がない住民は、どれも同じ本文の 401（`unauthenticated`、文面はログインの失敗とは別）`[assumed]`。本文は今の居住記録（`tenancies.is_current`）の住所 `address`・`nickname`・`bio`（どちらも未設定なら `null`）と、今の年齢（`age`、誕生日に JST の日付で進めたもの）と誕生日（`birthday`、`MM-DD`）だけで、住民・居住・住所・セッションの ID は返さない（ADR-0093 の D3・D4、§5）。確かめる順は、認証（401。数えない）→ 既定の流量の制限（住民ごと、security.md §3.5 の表にない経路の行で、表にないほかの経路と合わせて数える。429 `rate_limited`）→ 本処理 `[assumed]`。200 も 401 も `Cache-Control: no-store` | 200, 401, 429 | FR-001, FR-008, FR-092, FR-113, FR-127, ADR-0088, ADR-0093 |
| `PATCH` | `/api/v1/me` | ニックネーム・自己紹介を更新する。本文はオブジェクトで、キーは `nickname`・`bio` だけ（少なくとも 1 つ。省いた項目は変えない）`[assumed]`。それぞれ `null`（未設定に戻す）か、`nickname` は 1〜30 文字・`bio` は 1〜400 文字（コードポイントで数える）の文字列で、空文字・空白だけ・制御文字（`bio` だけは改行 `\n` を許す）・対になっていないサロゲートは 400（`validation_failed`）`[assumed]`。知らないキー（顔写真の項目を含む）も 400 で、何も変えない `[assumed]`。`age` と `birthday` は受け取らず、要求にどちらかがあれば 400（`validation_failed`）で、何も変えない（ADR-0093 の D2）。絵文字を含めば 400（`validation_failed`）、`reject` の段に当たれば 422（`content_rejected`）で、どちらも何も変えない（ADR-0070、§2.4）。確かめる順は、本文を読む前に認証（セッションがなければ `GET /me` と同じ本文の 401 `unauthenticated`）→ 既定の流量の制限（住民ごと、security.md §3.5 の表にない経路の行。429）→ 本文の形（400）→ 絵文字（400）→ `reject` の段（422）→ 更新 `[assumed]`。200 の本文は `{address, nickname, bio}`（`age` と `birthday` は返さない。誕生日を返すのは `GET /me` だけ、ADR-0093 の D4）で、`Cache-Control: no-store` | 200, 400, 401, 422, 429 | FR-009, FR-113, FR-124, FR-126, FR-127, ADR-0093, ADR-0070 |
| `DELETE` | `/api/v1/me` | 退去を受け付ける（§2.4 参照）。再認証が要り、直近 10 分以内に再認証していなければ 401（`reauthentication_required`）で何も変えない | 202, 401 | FR-093, ADR-0091, ADR-0116 |
| `GET` | `/api/v1/interest-categories` | 興味の一覧（`active` なものの `key`・`label`）だけを返す。認証なしで呼べる。興味ごとの住民の数などの件数は返さない | 200 | FR-109, ADR-0039 |
| `GET` | `/api/v1/me/interests` | 自分が選んだ興味を返す（本人だけ。登録のときに選んだか設定かも返さない）。過去の新聞の検索から推し量った興味（`inferred_interests`）は返さない（ADR-0045 の D8） | 200 | FR-109, ADR-0039, ADR-0045 |
| `PUT` | `/api/v1/me/interests` | 自分が選んだ興味を置き換える（一覧の `key` を 0〜5 個、`source = 'settings'`）。一覧にない値・`active` でない値・上限を超えた数は 400（`validation_failed`）。変更は次の配達回の J4 から効く。推し量った興味には触れない | 204, 400 | FR-109, ADR-0039, ADR-0045 |

**認証の経路**（ADR-0080・ADR-0116）:
- 認証なしの確認・再設定の経路（§4）は、アカウントがあるか・確認が済んでいるかを状態コードと応答の本文で明かさない。依頼の経路はいつも同じ 202 と同じ本文で、送るときだけメールを送る（ADR-0080 の D4・D6・D7）。登録は、メールアドレスが使用中でも新しい登録と同じ 201 と同じ本文で、住所を押さえず持ち主に知らせる（ADR-0117 の D8）。
- 確認と再設定のメールは web が送らず、要求と同じトランザクションで積む J18 `mail.send` を worker が送る（`MAIL_ADAPTER` は worker だけ、environment.md §8.1。async.md §4 J18、§2.4 の F-02 の流れ）。ペイロードは `{kind, auth_token_id}` だけ（使用中のメールアドレスでの登録の知らせは `{kind, resident_id}` だけ、ADR-0117 の D8）で、トークンとメールアドレスを持たない（security.md T-03）。メールアドレスの変更の確認が済んだときの前のアドレスへの知らせも、同じ J18（`kind = email_change_notice`）で送る。使用中のメールアドレスで登録の要求があったときの持ち主への知らせも、同じ J18（`kind = registration_attempt_notice`、リンクなし）で送る。リンクのトークンは URL のフラグメント（`#token=`）に置き、web の画面が本文で `POST /api/v1/email-verifications`・`POST /api/v1/password-resets` に送る `[assumed]`。
- 確認が済まない登録が住所を押さえるのは、登録（`credentials.created_at`）から 24 時間（ADR-0087、OQ-046 → 決定）。登録の確認のリンクも同じ時刻に切れ、送り直しても延びない。期限を過ぎた登録への送り直しは同じ 202 でメールを送らず、期限を過ぎたトークンは 400 `token_invalid`、ログインは 401 `unauthenticated`。期限を過ぎた登録は J14 が行ごと消す（`async.md` J14）。
- 確認が済んでいない住民のログインは、パスワードの誤りと同じ 401 `unauthenticated`。web は失敗の文面のそばに、確認のメールを送り直す導線を出す（ADR-0080 の D5）。
- セッションを無効にするのは、退去の受付だけが `invalidated_at` を付け（§2.4、ADR-0091 の D7）、ほかはどれもセッションの行を消す: ログアウト・`DELETE /api/v1/sessions/{id}`・再設定の完了（すべて）・パスワードの変更（今のセッションのほかすべて）・強制ログアウトと二要素認証の解除（運用者の CLI）（ADR-0116 の D4）。強制ログアウトは運用者の CLI だけで行い、HTTP の経路は作らない（§8）。
- **再認証**（ADR-0116 の D5・D8、ADR-0117 の D1）: 条件は、そのセッションで直近 10 分以内にパスワードを入れたこと（ログイン `POST /api/v1/sessions`・トークンの発行 `POST /api/v1/session-tokens`・`POST /api/v1/sessions/current/reauthentication` のどれも `sessions.reauthenticated_at` を書く。発行したばかりのトークンのセッションは、発行から 10 分は再認証を満たす）。要るのは MVP では次の 6 つで（段階 2 のエクスポートは作るときに足す）、満たさなければ 401 `reauthentication_required` を返して何も変えない。
  `DELETE /api/v1/me`・`PUT /api/v1/me/password`・`PUT /api/v1/me/email`・`POST /api/v1/me/second-factor`・`POST /api/v1/admin/reports/{id}/actions`・`POST /api/v1/admin/held-letters/{id}/actions`。
  直近 10 分以内は、`reauthenticated_at` が今から 10 分前より新しいこと（ちょうど 10 分は満たさない）。
  確かめる順番は、認証 → 流量の制限（security.md §3.5）→ ロールと二要素認証（admin の経路）→ 再認証 → 入力の検証と対象の確かめ（ADR-0116 の D5）。
- **二要素認証**（ADR-0116 の D6）: モデレーターが `POST /api/v1/me/second-factor` で TOTP の秘密を受け取り、`…/confirmation` で有効にする。有効にしたモデレーターは、ログイン（`POST /api/v1/sessions`）とトークンの発行（`POST /api/v1/session-tokens`、ADR-0116 の D6・D8）で `totp_code` も送る（なければ 401 `second_factor_required` でセッションを作らない。通れば `sessions.second_factor_at` を書く、ADR-0117 の D1）。作り直しと解除は運用者の CLI だけ（§8）。

興味は本人だけが読み書きできる。ほかの住民・モデレーターの興味を返す経路は作らない（§8、security.md §4.2）。
登録とプロフィール（`PATCH /api/v1/me`）に、年を含む生年月日の項目は置かない（ADR-0041 の D4）。誕生日（月日、`birthday`）は登録で必須で受け取る（この町の中の設定。架空でよい。OQ-077 → 決定、2026-11-21、ADR-0093 の D5）。
年齢と誕生日は登録で必須で受け取り、あとから変える経路はどこにも作らない（モデレーター・運用者の CLI を含む。OQ-064・OQ-077 → 決定、ADR-0093 の D1・D2）。年齢と誕生日を確かめる経路は作らない（ADR-0041 の D2）。
今の年齢は C2 が読むときに時計のアダプタで計算する: `age_at_registration` + 「`age_base_date` より後で、今日（JST）以前に来た誕生日（`birthday_month`・`birthday_day`）の回数」。登録の日が誕生日でもその日には上がらず、2/29 の住民はうるう年でない年は 3/1 に上がる（ADR-0093 の D3）。年齢は本人の `GET /me` と、F-01 の見せる条件を満たす `GET /profiles/{address}` だけが返す。誕生日は本人の `GET /me` だけが返す。
住所録・地図・掲示板・新聞・通知・検索・admin の応答には、年齢と誕生日を入れない（ADR-0093 の D4）。新聞の誕生日の欄（ADR-0074 の D9）は組 1・2 の住民ごとの版の紙面の中だけにあり（組 1・2 と一緒に作る、OQ-070）、API の応答の項目にはしない。
どの経路も、要求した住民や相手の年齢で応答・権限・照合の結果を変えない（ADR-0057 の D1・D2）。
住所録の検索（`GET /api/v1/address-book?q=`）からは興味を集めず、検索語を DB・ログに残さない（ADR-0045 の D1。OQ-059 → 決定、2026-11-20）。
興味を推し量るのは、段階 2 の自分に届いた過去の新聞の検索だけ（§7 F-06）。推し量った興味を本人・ほかの住民・モデレーターに返す経路と、本人が消す経路は作らない（§8、ADR-0045 の D8）。

### F-03 郵便受け

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/mailbox` | 配達済み（配達回が `done`）で、かつ `visible_at` を過ぎたものだけ、削除したものを除いて返す（ADR-0035）。`visible_at` は返さない | 200 | FR-030, FR-105 |
| `GET` | `/api/v1/mailbox/items/{id}` | 手紙は復号して返す。既読は記録しない。配達回が `done` でない項目（`failed` の回を含む、ADR-0094 の D7）と `visible_at` の前の項目は 404（存在を明かさない）。掲示板の経路の手紙（住所録の住所を見せないエントリ宛て、`letter_recipients.route` が `board_post`・`letter`）は差出人の住所を返さず、`route` と、`board_post` なら届いたもとの自分の投稿の `board_post_id` を返す（ADR-0065 の D15） | 200, 404 | FR-014, FR-017, FR-105, FR-122 |
| `DELETE` | `/api/v1/mailbox/items/{id}` | 郵便受けから削除する | 204 | FR-099 |

### F-04 個人宛の手紙

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `POST` | `/api/v1/letters` | 本文（2,000 字以内。絵文字を含めば 400 `validation_failed`、ADR-0069 の D13）と宛先と、任意の `request_review`（真偽値）を受け付ける。ルール表の手紙の項目に当てて、当たらなければ `pending` で保存し `{id, delivery_run_id}` を返す。`reject` の段に当たれば何も保存せずに 422（`letter_rejected`）。`review` の段だけに当たり `request_review` がなければ何も保存せずに 422（`letter_needs_review`）。`review` の段だけに当たり `request_review: true` なら `held` で保存し `{id}` を返す（ADR-0069）。宛先が知り合いでなければ、照合の前に何も保存せずに 422（`not_acquainted`）（ADR-0065） | 202, 400, 422, 429 | FR-011, FR-012, FR-112, FR-121, FR-124, ADR-0004, ADR-0069, ADR-0065 |
| `GET` | `/api/v1/letters/sent` | 送信済み一覧（投函済み / 確認中 / 配達済み / 差し戻し / 届けられませんでした） | 200 | FR-018, FR-078, FR-112 |
| `GET` | `/api/v1/letters/sent/{id}` | 送信済み手紙の詳細 | 200, 404 | FR-018 |

**宛先の確認**（ADR-0065 の D5。OQ-066 → 決定、2026-11-20）: 確かめる順番は、形式の確認 → 知り合いの確認 → ルール表の照合（下の投函のときの照合）。
宛先は住所か、自分の住所録のエントリの ID（`address_book_entry_id`。掲示板の投稿から足したエントリは住所を見せないので、こちらで指す。ADR-0065 の D12）のどちらか 1 つ。両方・どちらもなし・自分のものでないエントリの ID は 400 `validation_failed`。
宛先が送る人の知り合い（互いの住所録のエントリが相手の今の居住記録を指す（ADR-0065 の D2）か、宛先のエントリが投稿から足したもので、その投稿がオープンの掲載中で、エントリが投稿者の今の居住記録を指す（D7）。どちらもブロックは見ない）でなければ 422 `not_acquainted` を返す。
住所がない・空き家・どちらも足していない・片方だけ足している・投稿から足したエントリの投稿がオープンの掲載中でなくなった、のどれも同じ決まった文面で、何も保存せず、1 日の上限にも数えない（security.md T-05）。
住所を見せないエントリ（投稿から足したもの・届いた手紙から足したもの、ADR-0065 の D12・D15）宛ての手紙は、`GET /api/v1/letters/sent`・`/sent/{id}` でも宛先の住所を返さず（エントリの ID を返す）、受け取った側の郵便受けでも差出人の住所を返さない（§7 F-03）。
知り合いを確かめるのは投函のときだけ。投函したあとで知り合いでなくなった手紙（`pending`・`held`・承認されたもの。宛先がオープンを外した・投稿を消したものを含む、ADR-0065 の D6）は、そのまま配達のときの振り分け（届く・転送・差し戻し・`suppressed`、db.md §3）に進む。  
「配達済み」（`delivered`・`suppressed`）は、その配達回の手紙の時間帯の終わり（朝便 12:00・夕便 21:00）を過ぎてから見せる。
それまでは「投函済み」と見せ、宛先ごとの時刻（`letter_recipients.delivered_at`）は返さない（ADR-0035 の D10）。  
`suppressed` は「配達済み」として見せる。`held`（送った人が確認を頼んだ手紙）は「確認中」、`blocked`（モデレーターが却下した手紙）は「届けられませんでした」と見せ、
どちらも当たった規則・理由は返さない（ADR-0072 の D5・ADR-0069 の D4・D5）。  
**送信済みに出す期間**（ADR-0091 の D5）[assumed]: 確定した手紙（`delivered`・`suppressed`・`returned`・`blocked`）は、状態にかかわらず確定の時刻（`settled_at`、`blocked` は `decided_at`）から 30 日まで `GET /api/v1/letters/sent` と `/sent/{id}` に返す。30 日を過ぎた手紙は、行が残っていても（受取人が持っている `delivered`・通報された手紙）一覧に出さず、`/sent/{id}` は 404 `not_found`。確定していない手紙（`pending`・`scheduled`・`held`）は返し続ける。
J14 が手紙を消す（db.md §4）のは、どれもこの 30 日のあとなので、送った人からは消したかどうかも消した時期も見えず、`suppressed` の手紙も `delivered` の手紙と同じ時期に送信済みから消える（security.md T-06）。

**本文の絵文字**（ADR-0069 の D13・ADR-0070 の D2。OQ-076・OQ-087 → 決定）:
- 本文に絵文字（Unicode の `Emoji_Presentation` の性質を持つ文字と、U+FE0F・U+20E3・`Emoji_Modifier`・`Regional_Indicator` の文字。`[assumed]`）があれば、形式の確認で 400 `validation_failed` を返し、何も保存しない。1 日の上限に数えない。
- 顔文字（例 `(^_^)`）・`〒`・`「」` と、ふだん文字の形で出る記号（★・♪・♥・☀・☎・✉・©・®・™ など）は通す。後ろに U+FE0F を付けて絵の形にしたもの（例 ☀ U+FE0F）は 400 になる。
- web の手紙の入力欄は絵文字を受け付けない（入力・貼り付けで入らない）。API の 400 は、web を通らない要求への守り。
- 同じ定義を、手紙のほかの全ての書き込みと検索語にも当てる（§2.4）。

**投函のときの照合**（ADR-0069。OQ-076・OQ-087 → 決定）:
- 照合は暗号化の前に、ルール表の手紙の項目だけで行う。LLM は呼ばない。平文はメモリの中だけに置き、ログ・例外のメッセージに書かない。
- 項目は段（`reject` / `review`）を持つ。まず `reject` の段に当て、当たれば `letter_rejected`。当たらなければ `review` の段に当て、当たれば `letter_needs_review`（`request_review: true` なら `held`）。両方に当たる本文は `reject` を先にする（ADR-0069 の D10）。
- 本当の情報（`real_info`）は、本当の居住地・本当の年齢・街の外の連絡先（メールアドレス・電話番号・他のサービスのアカウントなど）を、聞く文・自分から書く文・ほかの人のものを書く文のどれでも対象にする。架空の街の住所と住民が設定した年齢は対象にしない（ADR-0069 の D12・ADR-0071）。
- 422 `letter_rejected` と `letter_needs_review` の応答は、決まった文面だけで、当たった規則・項目の種類・段・本文の位置を含めない。手紙は保存せず、1 日の上限にも数えない。
  2 つの 422 とほかの書き込みの 422 `content_rejected` を合わせた住民ごとの流量の制限を超えると 429 `rate_limited`（security.md §3.5。値は OQ-065）。
- web は `letter_rejected` を受けたら、送れないことの決まった文面（文言は OQ-065）を出し、確認を頼む選択は出さない。送った人は本文を直して送り直せる。
- web は `letter_needs_review` を受けたら、モデレーターに確かめてもらって送るか（y）・送らないか（n）をポップアップで聞く。y を選ぶとモデレーターが本文を読むことを書く（文言は OQ-065）。
  n なら何も送らない。y なら同じ本文と宛先に `request_review: true` を付けて送り直す。
- `request_review: true` でも、本文がどの規則にも当たらなければ、ふつうの手紙として `pending` で保存する。`reject` の段に当たれば `letter_rejected`。`held` の手紙は 1 日の上限に数える。
- 送ったときに当たらなかった手紙は、あとでルール表の版が上がっても当て直さない（ADR-0069 の D3）。

### F-05 配達スケジュール

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/delivery-schedule` | ADR-0004 の固定の時刻表と次の便を返す。新聞は定時（07:00 / 17:00）、手紙は時間帯（08:00〜12:00 / 18:00〜21:00）だけを返し、住民ごとの時刻は返さない（ADR-0035） | 200 | FR-021, FR-105, ADR-0004, ADR-0035 |

配達・組版を起こすエンドポイントは作らない（admin 用も作らない）。

**配達完了の通知の購読**（ADR-0076、FR-028・FR-102）

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/notifications/public-key` | VAPID の公開鍵を返す | 200 | FR-102, ADR-0076 |
| `PUT` | `/api/v1/me/push-subscription` | 今のセッションの購読を登録・更新する（`endpoint`・`keys.p256dh`・`keys.auth`）。`endpoint` が ADR-0076 の D6 の検査で外れたら 400（`validation_failed`） | 204, 400 | FR-102, ADR-0076 |
| `DELETE` | `/api/v1/me/push-subscription` | 今のセッションの購読を消す | 204 | FR-102, ADR-0076 |

- 応答には郵便の件数を含めない。認証と CSRF 対策は他のエンドポイントと同じ（security.md §3）。
- 1 セッションに購読は 1 つ。他のセッション・他の住民の購読は扱えない（security.md §4.2）。
- WebView のアプリ（MVP の後）はこの購読を作らない。`PushManager` がない環境では許可の操作を出さない（ADR-0122 の D2）。
- セッションの行を消すとき（ログアウト・セッションの取り消し・パスワードの再設定と変更・強制ログアウト）と、退去の受付でセッションを無効にするときは、そのセッションの購読も同じトランザクションで消す（ADR-0116 の D4）。

### F-06 朝刊・夕刊

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/newspapers/{id}` | 紙面の情報（休刊の印を含む）。`{id}` は版（`newspaper_editions.id`）。どの版か（`edition_key`）は返さない | 200, 404 | FR-031, FR-108, ADR-0098, ADR-0055 |
| `GET` | `/api/v1/newspapers/{id}/page` | web が認証してから C8 の HTML を中継する [assumed] | 200, 404 | FR-033, FR-108 |

MVP では、自分の郵便受けに届いた版だけを見られる（バックナンバーの F-12 は段階 2 で、同じく自分の郵便受けに届いた版だけ）。
ほかの版は、同じ配達回のものでも 404（存在を明かさない）。版からほかの住民の興味が分からないようにする（ADR-0039 の D11）。

**過去の新聞の検索**（段階 2、S2-3 で足す。FR-119・FR-109、ADR-0045）: `GET /api/v1/newspapers?q=`（バックナンバーの一覧に検索語を付けたもの）。
- 対象は、`done` の配達回で自分の郵便受けに届いた版の記事の見出しと文だけ。ほかの版・休刊の回は出さない。応答はカーソル方式で、総数・件数・`edition_key` を返さない（B-04 と同じ）。
- 検索語に絵文字があれば 400（`validation_failed`）で、検索も照合もしない（ADR-0070 の D2）。
- 検索語は、NFKC・小文字にそろえて、`active` な興味の `label` と `keywords` にメモリの中だけで照合する（LLM は使わない）。当たった興味の ID だけを `inferred_interests` に書き、検索語は DB・ログ（アクセスログのクエリ文字列を含む）・ジョブのペイロード・例外のメッセージに残さない。
- `inferred_interests` に書けなくても検索の結果は返す。応答には、当たった興味も、推し量ったかどうかも含めない（ADR-0045 の D8）。
- web は検索の入力欄のそばに、推し量って新聞を届けることを明るく開いた文で示す（文言は仮置き、ADR-0045 の D7）。同意の画面・チェックは置かない。
- 住民は推し量ることを止められない（OQ-072 → 決定、2026-11-21、ADR-0053）。照合と書き込みは、この検索の要求の処理の一部として、どの住民の検索でもいつも行う。推し量りを切る（照合を止める）引数は受け付けない。並び替えや期間で絞るなど、照合を止めない引数を置くかは、S2-3 で検索のしかたと合わせて決める。止める設定の経路・`/me` と `/me/interests` の止める項目・住民ごとの例外の分岐は作らない（§8）。
- 照合の位置・書き込みに失敗したときの扱い・知らせの文と画面・B-09 の確かめ方は、S2-3 の設計で整理してここに書く（ADR-0053 の D4）。
- 流量の制限は、住民ごとに 1 時間 60 回（住所録の検索と同じ）。超えると 429（`rate_limited`）で、検索も照合もしない（security.md §3.5、ADR-0088 の D2）。

### F-07 町内掲示板

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/board` | `published` の投稿だけを返す。各投稿に `accepts_letters` を含める。投稿者の住所は、オープンの投稿でも含めない | 200 | FR-041, FR-042, FR-122, ADR-0065 |
| `GET` | `/api/v1/board/posts/{id}` | `published` の投稿の詳細（`accepts_letters` を含め、投稿者の住所は含めない） | 200, 404 | FR-042, FR-122, ADR-0065 |
| `POST` | `/api/v1/board/posts` | 本文（1,000 字以内。絵文字を含めば 400 `validation_failed`）と、任意の `accepts_letters`（真偽値、既定は false）を受け付け、`reject` の段に当たれば何も保存せずに 422（`content_rejected`）、当たらなければ `awaiting_review` で保存する（§2.4、ADR-0070） | 202, 400, 422, 429 | FR-043, FR-122, FR-124, FR-126, ADR-0004, ADR-0065, ADR-0070 |
| `PATCH` | `/api/v1/board/posts/{id}` | 自分の投稿のオープン（`accepts_letters`）を切り替える。受け取るのは `accepts_letters` だけ（ほかの項目は 400 `validation_failed`）。本人以外と `deleted` の投稿は 404。審査し直さず、投稿の 1 日の上限に数えない | 200, 400, 404 | FR-122, ADR-0065 |
| `GET` | `/api/v1/me/board-posts` | 本人に見せる状態（掲載待ち / 掲載済み / 掲載見送り）と `accepts_letters` | 200 | FR-044, FR-122 |
| `DELETE` | `/api/v1/board/posts/{id}` | 投稿を削除する（本人または管理者） | 204 | FR-050 |

**掲示板の経路**（ADR-0065 の D7・D10〜D12。OQ-081 → 決定、2026-11-21）:
- オープンは投稿ごと。`accepts_letters: true` の投稿が `published` の間だけ効き、期限はない。`awaiting_review`・`approved`・`rejected`・`deleted` の投稿では効かない `[assumed]`。
- 投稿者の住所は、どの投稿の応答にも含めない（投稿と住所を結び付けて見せない、ADR-0065 の D12）。宛先は投稿の ID で指す。
- 投稿を見た住民 X が、オープンの掲載中の投稿 P から投稿者 Y を住所録に足すと（`POST /api/v1/address-book` に `board_post_id = P`、§7 F-09）、そのエントリは `acquainted: true` になり、X はそのエントリ宛てに（`address_book_entry_id`、§7 F-04）Y へ手紙を出せる。
  効くのは P から足したエントリだけで、住所を入れたエントリやほかの投稿から足したエントリでは効かない（P を見ていない住民は、この経路では出せない、D7）。
  向きは X から Y だけ。Y が X に出すには、Y が X からの手紙で X を足し返す（`POST /api/v1/address-book` に `mailbox_item_id`。互いの追加になる、ADR-0065 の D15）か、X のオープンの投稿から Y が X を足すことが要る。
- オープンにした時点で、その投稿を見た住民からの手紙を許したことになる。一人ずつ許す経路・申請・承認の経路は作らない（§8）。
- オープンを外す・投稿を消す・退去する・引っ越すと、その時点からその投稿の経路は効かない。それより前に投函した手紙は届く（§7 F-04）。相手には何も知らせない。
- web はオープンの投稿に、住所録に足す導線を出す。

### F-08 通報・ブロック・モデレーション

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `POST` | `/api/v1/reports` | 通報を受け付ける（通報した人に処理状態は返さない）。手紙は `mailbox_item_id`、掲示板の投稿は `board_post_id` で指す（どちらか 1 つ。両方・どちらもなし・`letter_id` は 400 `validation_failed`）。手紙は受取人の自分の郵便受けの行だけを受け付け、条件は下の「手紙の通報」に書く（ADR-0078 の D8〜D10）。理由に絵文字を含めば 400（`validation_failed`）、`reject` の段に当たれば何も保存せずに 422（`content_rejected`）（§2.4、ADR-0070）。住民ごとの流量の制限（1 時間 10 回）を超えると 429（`rate_limited`、security.md §3.5、ADR-0088） | 202, 400, 422, 429 | FR-076, FR-079, FR-124, FR-126, ADR-0078, ADR-0088 |
| `POST` | `/api/v1/blocks` | ブロックを登録する。本文は `address`（相手の住所の文字列）か `address_book_entry_id`（自分の住所録のエントリの ID。住所を見せない相手はこちらで指す。ADR-0065 の D12）のどちらか 1 つで、両方・どちらもなし・自分のものでないエントリの ID は 400 `validation_failed`。相手を `resident_id` などの ID では指さない `[assumed]`（§1 の 4）。住民ごとの流量の制限（1 時間 20 回）を超えると 429（`rate_limited`、security.md §3.5、ADR-0088） | 201, 400, 429 | FR-068, ADR-0088 |
| `GET` | `/api/v1/blocks` | 自分のブロックリストを返す | 200 | FR-068 |
| `DELETE` | `/api/v1/blocks/{id}` | ブロックを解除する | 204 | FR-068 |
| `GET` | `/api/v1/admin/reports` | 通報一覧（admin のみ）。手紙の通報でも本文は返さない | 200 | FR-077, FR-078 |
| `GET` | `/api/v1/admin/reports/{id}/letter` | 通報された手紙を 1 通だけ復号して返す（admin のみ）。条件は下に書く | 200, 404 | FR-078, NFR-005, ADR-0072, ADR-0078 |
| `POST` | `/api/v1/admin/reports/{id}/actions` | 通報に対する操作（approve / reject / dismiss。それ以外は 400（`validation_failed`））。住民への処置（停止・警告など）の操作と値は置かない（ADR-0032。内容は OQ-048）。再認証が要る（401 `reauthentication_required`、ADR-0116 の D5） | 200, 400, 401, 403 | FR-077, FR-081, ADR-0032, ADR-0116 |
| `GET` | `/api/v1/admin/moderation-queue` | `review` ラベルの審査キュー（admin のみ）。掲示板の投稿だけで、手紙の行は返さない（`moderation_queue` に手紙の行はない、ADR-0069）。`board_posts.status = 'awaiting_review'` の投稿ごとに、同じ投稿の行のうちいちばん新しい行（`created_at` が最大、閉じた行かどうかによらない）を 1 行だけ返す（同じ投稿は 1 回だけ出て、持ち越した直後で移し先の回の J1 の前も出る、ADR-0095 の D5）[assumed] | 200 | FR-080, ADR-0005, ADR-0072, ADR-0069, ADR-0095 |
| `GET` | `/api/v1/admin/held-letters` | 確認待ちの手紙（`held`）の一覧（admin のみ）。本文を含めず、ID・送った日時・当たった規則の ID だけ。呼んだモデレーターが当事者の手紙は出さない。総件数は返さない | 200 | FR-112, ADR-0069 |
| `GET` | `/api/v1/admin/held-letters/{id}` | 確認待ちの手紙を 1 通だけ復号して返す（admin のみ）。条件は下に書く | 200, 404 | FR-112, NFR-005, ADR-0069 |
| `POST` | `/api/v1/admin/held-letters/{id}/actions` | 確認待ちの手紙への操作（`approve` / `reject`。それ以外は 400（`validation_failed`））。条件は取得と同じ。再認証が要る（401 `reauthentication_required`、ADR-0116 の D5） | 200, 400, 401, 404 | FR-112, ADR-0069, ADR-0116 |

admin の経路は、モデレーターのロールがあり二要素認証を済ませたセッションだけが呼べ、そうでなければ 403（`forbidden`）。上の表の、手紙を返す 2 つの取得（`/admin/reports/{id}/letter`・`/admin/held-letters/{id}`）と確認待ちの手紙への操作は、下の条件のとおり 404 を返す（ADR-0116 の D6、§4）。

**手紙の通報**（`POST /api/v1/reports`、ADR-0078 の D8〜D10）
- 手紙を通報できるのは、その手紙を受け取った住民だけ。要求は `mailbox_item_id`（`GET /api/v1/mailbox` が返す郵便受けの行の ID）で手紙を指す。手紙の ID（`letter_id`）は受け取らない（400 `validation_failed`）。送った人が投函の応答で受け取る `{id}` では通報できない。
- `reports` に行を作るのは、郵便受けの行が次のすべてを満たすときだけ: 呼んだ住民の行である・`kind = 'letter'` で `visible_at` を過ぎ、`deleted_at IS NULL` である・行が指す手紙が `delivered` である。
- 行には `content_kind = 'letter'` と、郵便受けの行から引いた `letters.id` を `content_id` に書く。郵便受けの行の ID は保存しない。
- 条件に合わないとき（ほかの住民の行・見せる前の行・削除した行・新聞や掲示板の行・存在しない ID）は、条件に合うときと同じ 202 と同じ本文を返し、何も保存しない（存在と状態を明かさない。§4 の 404 の例外、`security.md` §4.3）。
- 理由の絵文字（400）と `reject` の段（422 `content_rejected`）は、郵便受けの行の確かめより前に確かめる。
- 掲示板の投稿の通報は `board_post_id` で指す。

**通報された手紙の取得**（`GET /api/v1/admin/reports/{id}/letter`、ADR-0072 の D4 (c)）
- この経路は決定（OQ-043 の答え、2026-11-19、ADR-0078 の D2）。住民が通報した手紙は、モデレーターが下の条件で確かめてよい。通報の行があるのは、受取人が通報した `delivered` の手紙だけ（上の「手紙の通報」）。
- 返すのは、通報が `open`・対象が手紙・呼んだモデレーターがその手紙の当事者（送った人・受け取った人・通報した人）でない・
  セッションが二要素認証を済ませている、のすべてを満たすときだけ。満たさなければ 404（存在を明かさない）。
- 1 回の呼び出しで返すのは、その通報の手紙 1 通だけ。複数の手紙をまとめて返す経路・本文の一覧・本文の検索は作らない。
- 呼ぶたびに `moderation_actions` に `view_letter` の行を書く。書けなければ本文を返さない（同じトランザクション）。
- 応答には `Cache-Control: no-store` を付ける。
- 通報されていない手紙を見る経路は、次の確認待ちの手紙の経路だけ。`blocked`・`pending` などほかの状態の手紙を見る経路はない（OQ-052 → 決定、2026-11-20、ADR-0069 の D5）。

**確認待ちの手紙の確認**（`/api/v1/admin/held-letters`、ADR-0069 の D5）
- 送った人が投函のときに確認を頼んだ（`request_review: true`）手紙だけが対象。確認待ちの手紙は `review` の段に当たった手紙からだけ出る。`reject` の段に当たった手紙は保存しないので、ここに出ない（ADR-0069 の D5・D11）。
- 取得と操作は、手紙が `held`・呼んだモデレーターがその手紙の当事者（送った人・宛先の住民）でない・セッションが二要素認証を済ませている、のすべてを満たすときだけ。満たさなければ 404。
- 取得のたびに `moderation_actions` に `letter_id` 付きの `view_letter` の行を書く。書けなければ本文を返さない（同じトランザクション）。応答には `Cache-Control: no-store` を付ける。
- 1 回の呼び出しで返す本文は 1 通だけ。一覧は本文を返さない。本文の検索は作らない。
- `approve`: `held` → `pending` にし、`nextDeliveryRun(now)` の配達回に入れる（§2.3 の `FOR SHARE` の手順）。`moderation_actions` に `approve` を書く。次の配達回で届く。
- `reject`: `held` → `blocked` にし、`decided_at` を書く。`moderation_actions` に `reject` を書く。送った人には「届けられませんでした」と見せる。
- 状態の更新は `WHERE id=$1 AND state='held'` で行う。すでに操作された手紙への操作は 404（2 人のモデレーターが同時に操作しても 1 回だけ効く）。

### F-09 住所録

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/address-book` | 自分の住所録を返す（`?q=` で本文内検索）。各エントリに `acquainted`（真偽値。そのエントリ宛てに今手紙を出せるか。互いの追加（ADR-0065 の D2）か、投稿から足したエントリでその投稿がオープンの掲載中（D7）、ADR-0065 の D4）と `source`（`address`・`board_post`・`letter`）を含める。住所を見せないエントリ（`board_post`・`letter`）は住所を返さない（`address: null`）。`board_post` のエントリは `board_post_id` を返し、投稿が物理削除されたあとは `board_post_id: null`（エントリは残る、D6・D12）。`q` に絵文字を含めば 400（`validation_failed`、ADR-0070 の D2）。`q` のある要求は住民ごとの流量の制限（1 時間 60 回）を超えると 429（`rate_limited`、security.md §3.5、ADR-0088） | 200, 400, 429 | FR-059, FR-051, FR-053, FR-122, FR-124, ADR-0065, ADR-0070, ADR-0088 |
| `POST` | `/api/v1/address-book` | エントリを追加する。住所・`board_post_id`・`mailbox_item_id` のどれか 1 つを受け取る（2 つ以上・どれもなしは 400 `validation_failed`）。`mailbox_item_id` なら、それが本人の郵便受けの、掲示板の経路で自分の投稿に届いた手紙（`route = 'board_post'`）で、差出人が送ったときの家に今も住んでいるときだけ、差出人の今の居住記録を指すエントリ（`source: "letter"`、`address: null`）を作って 201 を返し、そうでなければ 404（ADR-0065 の D15。同じ手紙から 2 度は足せない）。住所なら、住所がない・空き家・相手が足していない、のどれも同じ 201 と `acquainted: false` を返す（D2 を満たせば `acquainted: true`）。`board_post_id` なら、その投稿がオープンの掲載中で、投稿者が今住んでいて、本人の投稿でないときだけ、投稿者の今の居住記録を指すエントリを作って 201 と `acquainted: true` を返し、そうでなければ 404（ADR-0065 の D7・D12）。同じ投稿から 2 度は足せない（住所の重複と同じ扱い）。JST の暦日ごとに 1 日 20 件まで `[assumed]`、超えたら 429（`daily_limit_reached`）。数えは消しても減らない（`db.md` §2 `address_book_daily_counts`）ので、消して足し直しても上限は戻らない。相互にならない追加が続くと 429（`add_suspended`、ADR-0066。§6）。足された側には何も知らせない。任意のメモに絵文字を含めば 400（`validation_failed`）、`reject` の段に当たれば何も作らずに 422（`content_rejected`）で、どちらも上限に数えない（§2.4、ADR-0070） | 201, 400, 404, 422, 429 | FR-051, FR-052, FR-122, FR-124, FR-125, FR-126, ADR-0065, ADR-0066, ADR-0070 |
| `PATCH` | `/api/v1/address-book/{id}` | メモの変更と、手で住所を直すこと（ADR-0003）。住所を直すときは `registered_tenancy_id` をそのときの居住記録に取り直す（相手も今の居住記録を指していれば知り合いに戻る、ADR-0065 の D6）。住所を見せないエントリ（`board_post`・`letter`）に住所を入れると、住所を入れたエントリ（`source: "address"`）になり `board_post_id` を外す（D12。住所を見せないエントリとは知り合いの組にならない、D2）。住所を変える更新は、追加と同じ 1 日 20 件に数え、超えたら何も変えずに 429（`daily_limit_reached`、ADR-0065 の D4）。相互にならない追加の停止のあいだは、住所を変える更新も何も変えずに 429（`add_suspended`、ADR-0066 の D3）。メモだけの更新は数えず、止めない。メモに絵文字を含めば 400（`validation_failed`）、`reject` の段に当たれば 422（`content_rejected`）で、どちらも何も変えない（§2.4、ADR-0070） | 200, 400, 422, 429 | FR-056, FR-057, FR-124, FR-125, FR-126, ADR-0003, ADR-0065, ADR-0066, ADR-0070 |
| `DELETE` | `/api/v1/address-book/{id}` | エントリを削除する。その時点から両方とも知り合いでなくなり、相手には知らせない（ADR-0065 の D6） | 204 | FR-053, FR-122 |

**知り合いの登録**（ADR-0065。OQ-066・OQ-040 → 決定、2026-11-20）: ふつうの経路（既定）は、住所を入れて住所録に足すこと。相手も自分を足したとき（互いのエントリが相手の今の居住記録を指すとき）に知り合いになる。
「申請」の資源・申請の一覧・承認の経路は作らない。足し返すことが承認にあたる。足された側には、通知・一覧・件数のどれでも知らせない（§8）。
掲示板の経路（ADR-0065 の D7）は、オープンの掲載中の投稿から `board_post_id` で足すこと。投稿者の住所は見せない（§7 F-07）。
投稿者は、その経路で届いた手紙から `mailbox_item_id` で差出人を足し返す（ADR-0065 の D15。差出人の住所は見せない）。足し返すと互いの追加（D2）になり、オープンを外しても続く。
`acquainted` は、ブロックを見ずに `registered_tenancy_id`・`tenancies.is_current`・`address_book.source`・`board_post_id` とその投稿（`status = 'published'`・`accepts_letters`）からそのつど求める（db.md §2）。
互いの追加（D2）にする組は、住所を入れたエントリどうしか、投稿から足したエントリと手紙から足したエントリだけ。住所を入れたエントリと住所を見せないエントリは組にしない。
足した側が、相手もすでに自分を足していたと知れる程度は許す（ADR-0065 の D13、OQ-081 → 決定）。守りは 1 日 20 件の上限と、相互にならない追加の停止（ADR-0066）。
掲示板の経路で新しく分かるのは、投稿から足したエントリの `acquainted` が、投稿がオープンの掲載中の間は true で外すと false に戻ること（オープンは掲示板で誰にでも見える）と、投稿者が届いた手紙から足し返したことだけ。投稿者が前から住所を入れて足していても、投稿から足したエントリとは組にしないので、匿名の投稿と住所は結び付かない。住所を入れたエントリの `acquainted` は掲示板の経路で変わらない。
投稿が消され、物理削除されても、投稿から足したエントリは残る（`board_post_id: null`。web は決まった文面「消えた掲示板の投稿から足した相手」と足した日付・メモで示す、ADR-0065 の D6・D12）。

**相互にならない追加の停止**（ADR-0066。OQ-081 → 決定、2026-11-21）:
- 判定は §6 の数え方のとおり（7 日・100 件・2% は `[assumed]`）。M に入れるのは互いに足したエントリ（ADR-0065 の D2）だけで、掲示板の経路だけの相手は入れない。
- 止めるのは追加と住所を変える `PATCH` だけ。削除・メモだけの `PATCH`・住所録の読み出し・手紙・掲示板は止めない。
- 429 `add_suspended` は決まった文面だけで、割合・件数・残り・解除の時刻を返さない。何も変えず、数えにも入れない。
- 止めた状態は保存せず、要求のたびに求める。7 日の窓から外れるか足し返されれば自然に戻る。解除・延長の経路は作らない（§8）。

### F-19 架空の街の地図

地図のためのエンドポイントは、入居の一覧の 1 つだけ（ADR-0083 の D3）。地図は全住民で共有する 1 枚の白黒の SVG で（ADR-0061、OQ-044 → 決定）、C1（Web クライアント）の静的なファイルとして
同じオリジンから配り、`<img>` で出す。土台の画像はどの住民にもバイト単位で同じ。`/api/v1/` の下に画像・位置・座標を返す経路を作らず、住所と画像の上の位置の対応も返さない。

土台の画像（C1 の静的なファイル、`/api/v1/` の外。YGO-118、`[assumed]`）:

- web が `GET /map/town-base.svg` で、レポジトリの `src/client/map/town-base.svg` をそのまま返す（読み込みのときに 1 回だけ読み、どの要求にも同じバイト列）。
- 認証なしで、Cookie を読まず `Set-Cookie` を返さない。流量の制限（security.md §3.5 の規則の表は `/api/v1/*` だけ）に数えない。
- 頭は `Content-Type: image/svg+xml`・`X-Content-Type-Options: nosniff`・`Content-Security-Policy: default-src 'none'`・`Cache-Control: no-cache`。
- 画像に描くのは白の背景・番 1〜90 の区画・区画の上の「N番」のラベルだけ（ADR-0083 の D4）。区画の位置と大きさは C1 の配置の定義（`src/client/map/layout.ts`、ADR-0084 の D4）と同じ値。

| メソッド | パス | 要約 | 状態コード | FR / ADR |
|---|---|---|---|---|
| `GET` | `/api/v1/addresses/occupancy` | 入居の一覧。街のすべての家（住所のプールの静的な定義の住所）について、住所と `occupied`（真偽値）だけを返す。認証なしで呼べ、セッションの有無・呼んだ人で応答を変えない（OQ-079 → 決定、2026-11-21）。キャッシュせず要求のときの状態を返し、候補と合わせた IP ごとの流量の制限（10 分 60 回）を超えると 429 `rate_limited`（security.md §3.5、ADR-0084 の D14・D18・ADR-0088） | 200, 429 | FR-115, ADR-0083, ADR-0084, ADR-0088 |

応答（ADR-0084 の D15、`[assumed]`）:

```json
{ "houses": [ { "address": "夕暮ヶ丘三丁目 2-5", "occupied": true } ] }
```

- `occupied` は、`addresses.status` が `active`・`dormant` なら `true`（休眠は空き家にしない）、使われたことのない住所（`addresses` に行がない）と `vacant_deleted`・`vacant_expired`・`vacant_forwarded` なら `false`。状態の種類は返さない（ADR-0084 の D13）。
  MVP で起きるのは `active`・使われたことのない住所・`vacant_deleted` だけ。休眠を空き家にする判定と転送中の旧住所の示し方は OQ-088（持ち越し）。
- 示すのは要求を受けたときの状態（ADR-0084 の D14、`[assumed]`）。退去のすぐあとの要求では `false` になる。
- 並びは番・号の数の順で、登録の順・状態に依らない。ページング・`total`・件数（住んでいる家の数・空き家の数）は返さない（§1 原則 2・§8）。
- ニックネーム・自己紹介・年齢・住み始めた日・`status` の値は返さない。
- 応答に `Cache-Control: no-store` を付け、Cookie を読まず `Set-Cookie` を返さない（ADR-0084 の D18、`[assumed]`）。

印（OQ-054 → 決定、2026-11-20、ADR-0084）は C1 が土台の上に重ね、住所から位置を求めるのは C1 の静的な配置の定義と計算で行う
（`src/client/map/layout.ts` の `mapPositionOf`。プールにある住所には番の区画の中の号のマスの中心を返し、それ以外には `null`）。
印に使う住所は、すでにある経路が本人に返すものだけで、位置・座標は足さない（住所録に足したのは `acquainted` だけ、ADR-0065 の D4）。

| 印 | 使う経路 | マイルストーン |
|---|---|---|
| 自分の家（窓の中心に置く） | `GET /api/v1/me` の住所 | M1 |
| 登録のときの候補（候補の一覧と同じ見出し。候補の印を押すか、一覧から選ぶ。OQ-080 → 決定、2026-11-21、ADR-0084 の D7） | `GET /api/v1/addresses/candidates` | M1 |
| 登録の画面の空き家の印（入居の層の `occupied: false` の印。押して選べる。OQ-089 → 決定、2026-11-22、ADR-0084 の D7） | `GET /api/v1/addresses/occupancy` | M1 |
| 知り合いの家 | `GET /api/v1/address-book` のすべてのエントリの住所（`acquainted` によらず、C1 の地図の画面は `acquainted` を読まない。登録した時点の住所、ADR-0003。OQ-071 → 決定、ADR-0051）。掲示板の投稿から足したエントリは住所を返さない（`address: null`）ので、印は付かない（ADR-0065 の D12） | M2 |

入居の層（FR-115）は、C1 が入居の一覧の応答から家ごとに白黒の 2 つの形のどちらかの印を描き、上の印をその上に重ねる（ADR-0084 の D8）。登録の画面（M1）とログインした住民の地図の画面（M1）の両方に出す。

登録のときの選び方（OQ-080 → 決定、2026-11-21。OQ-089 → 決定、2026-11-22。ADR-0084 の D7）: 住民は登録の画面の地図の候補の印か空き家の印を押すか（キーボードでも選べる）、候補の一覧から住所を選ぶ。選ぶのは C1 の中で、選んだ住所は登録の要求（§7 F-02 の `POST /api/v1/registrations`）で送る。
登録の要求は提示した候補かどうかを確かめず、割り当てられない住所（MVP では `addresses` に行のある住所）と同時の登録の負けた側は同じ 409 になる（ADR-0082 の D3）。409 なら C1 は決まった文を出し、選択を外し、`candidates` と `occupancy` を取り直す（ADR-0084 の D7、`[assumed]`）。
印を押して選ぶための経路・応答の項目は足さず、`GET /api/v1/addresses/candidates`・入居の一覧・登録の要求の形は変えない。入居の一覧に選べるか（割り当てられるか）の項目は足さない（ADR-0084 の D16）。
押して選べるのは登録の画面の候補の印と空き家の印だけで、入居の印・自分の家と知り合いの家の印・土台と、ログインしたあとの地図の画面の印は押しても何も起きない。

OQ-066 の答え（2026-11-20、ADR-0065）で、知り合いには相手の同意（互いの追加か掲示板でのオープン）が要ると決まり、`GET /api/v1/address-book` の各エントリに `acquainted` が入った（§7 F-09）。
地図の印は、住所録のすべてのエントリに付ける（OQ-071 → 決定、2026-11-20、ADR-0051 の D1。OQ-054 の答え「2:1」、ADR-0084 の D1 (c) のまま）。地図の「知り合い」は自分の住所録に入れた住民で、手紙・新聞の知り合いと定義を分ける（ADR-0051 の D2）。
印の有無・形・見出し・代替テキストを `acquainted` で変えないので、地図の印から相手が自分を住所録に入れたかは分からない（ADR-0051 の D3）。片方だけ足したエントリにも印が付くので、印があっても手紙を出せるとは限らない（出せるかは住所録の画面と手紙の画面の `acquainted`）。応答の形は変えない。

**画面の確かめ方の約束**: 地図の画面が呼ぶ API は、`me`・`candidates`・`address-book`・`occupancy` の 4 つだけ（登録の画面は `candidates` と `occupancy` の 2 つ。ADR-0084 の D5）。ほかの住民の情報を地図のために取りに行かない。ログインしたあとの地図の画面は、M1 では `me` と `occupancy` だけを開いたときに 1 回ずつ呼び、429 や失敗でも取り直さない `[assumed]`（住所録は M2）。登録の画面は `candidates` と `occupancy` を開いたときに 1 回ずつ呼び、429 や失敗でも取り直さない `[assumed]`（2 つは IP ごとに 1 つの流量の制限を共有する、security.md §3.5）。登録の画面はほかに `POST /api/v1/registrations` を 1 回押して 1 回だけ送り、自動では送り直さない。取り直すのは登録が 409 のときだけで、409 が 1 回返るごとに選択を外して `candidates` と `occupancy` を 1 回ずつ取り直す（ADR-0084 の D7）。

### 段階 2 以降（F-10〜F-18）

この文書の範囲外。MVP のパスの形を広げる。

- 画像のアップロード（F-11、段階 2）: API は `images` の行を `state = 'pending'` で作り、同じトランザクションで J13（`image.process`、`singletonKey` は `'image.process:<image_id>'`）を積む（async.md J13）。パスの形は段階 2 で決める `[assumed]`

---

## §8 作らない API

| 経路 / 機能 | 理由 |
|---|---|
| WebSocket・SSE・ロングポーリング | P-1 に反する |
| 新着の件数・未読件数 | P-2 に反する（FR-017） |
| 既読フラグの操作・記録 | FR-017 に反する |
| 総件数（ページングの `total`） | P-2 に反し、カーソル方式で不要 |
| いいね・反応 | P-2 に反する（FR-038） |
| 誰が自分を住所録に登録しているか（一覧・件数・通知） | FR-058。足されたことは知らせない（ADR-0065 の D3、OQ-066・OQ-040 → 決定） |
| 住所録の申請の一覧・承認の経路 | 申請を見せない（OQ-066 の答え「申請来ていることを確認できなくする」、ADR-0065 の D3）。承認は足し返すこと |
| 掲示板の投稿者が手紙を受け取る相手を一人ずつ許す経路・手紙の申請の経路 | オープンにした時点で許したことになる（OQ-081 の答え 2、ADR-0065 の D10） |
| 掲示板の投稿者の住所を返す経路（オープンの投稿でも）・投稿から足したエントリの相手の住所を返す経路 | 投稿と住所を結び付けて見せない。宛先は投稿とエントリの ID で指す（ADR-0065 の D12） |
| 相互にならない追加の停止の状態・割合・件数・解除の時刻を返す経路・手で解除や延長をする経路 | 判定の境目を探れ、件数を見せることになる（ADR-0066 の D2・D4、P-2） |
| 配達・組版を今すぐ起こす操作 | ADR-0004 の定時配達に反する |
| 通知を今すぐ送る・試しに送る操作 | 通知は worker が配達回ごとに新聞と手紙の 1 回ずつだけ送る（ADR-0076 の D2・ADR-0035 の D11） |
| 住民ごとの手紙の時刻（`visible_at`・`delivered_at`）を返す経路 | 受け取った時刻を送った人に知らせない（ADR-0035 の D10） |
| LLM の判断をそのまま返す経路 | NFR-011 に反する |
| ほかの住民の興味を返す経路 | 興味は本人だけのもの（ADR-0039 の D5） |
| 興味ごとの住民の数 | P-2 に反し、興味を推し量れる（ADR-0039 の D5） |
| 版の一覧・どの版かを返す経路 | 版からほかの住民の興味が分かる（ADR-0039 の D11） |
| 検索の履歴 | 検索語を残さない（ADR-0045 の D4。住所録の検索からは興味を集めない） |
| 推し量った興味（`inferred_interests`）を返す・消す経路 | 本人が見て消す仕組みは設けない（OQ-059 の答え 4、ADR-0045 の D8）。本人・ほかの住民・モデレーターのどの経路にも返さず、エクスポート（F-15）にも入れない |
| 推し量ることを止める設定（経路・`/me` と `/me/interests` の項目）・推し量りを切る検索の引数 | 住民は止められない（OQ-072 の答え「(i) 止められない」、ADR-0053 の D1・D2）。止める手段を置くと、本人が見て消す仕組みを設けないこととの二重基準になる |
| 地図の位置・座標・画像を返す経路 | 位置は C1 の静的な配置の定義と計算で求め、画像は C1 の静的なファイル。地図のための経路は入居の一覧だけ（ADR-0083 の D3・ADR-0084 の D4） |
| 地図の候補の印・空き家の印で選んだことを送る経路・選んだ住所を登録の前に押さえる経路 | 印を押して選ぶのは C1 の中で、選んだ住所は登録の要求で送り、割り当てられるかは登録の要求で確かめる（ADR-0084 の D7・D16、ADR-0082 の D3） |
| 住んでいる家・空き家の数（地図の表示） | P-2 に反する。入居の一覧は住所と 2 値だけで、件数・総数を返さない（ADR-0084 の D9・D15） |
| 年齢と誕生日を変える経路（本人・モデレーター・運用者のどれも） | 答え「変更は不可」（OQ-064・OQ-077、ADR-0093 の D2） |
| メールアドレスでアカウントがあるか・確認が済んでいるかを返す経路（認証の経路の応答の違いを含む） | メールアドレスから住民を探れる（security.md §3.1・T-05、ADR-0080 の D4） |
| 強制ログアウトの経路（admin の経路を含む） | 運用者の CLI だけで行う。モデレーターが住民へ処置をする手段にしない（ADR-0116 の D4・ADR-0032） |
| 二要素認証の作り直し・解除の経路 | パスワードを盗んだ側が二要素認証を外せる。運用者の CLI だけで行う（ADR-0116 の D6） |
| セッションの IP アドレス・端末の情報を返す経路 | 持たない（ADR-0116 の D3） |
| 年齢と誕生日で住民を探す・並べる・絞る経路（「今日が誕生日の住民」の一覧を含む） | 年齢や誕生日で住民を探せる（security.md T-05）。年齢は D4 の条件のプロフィールでだけ見せ、誕生日は本人にだけ返す。誕生日の住民は知り合いの紙面の誕生日の欄にだけ載る（ADR-0093 の D4・ADR-0074 の D9） |
---

## §9 未確定事項

- **締め切り直前の書き込みの扱いの詳細**: 競合状態の正確な手順は async.md に引き継ぐ。
- **掲載済み投稿を本人が削除したときの組み直し**: ADR-0091 と同じ組み直しジョブを使う予定 [assumed]。
- **投函の取り消し API を作るか**: 範囲外（MVP では作らない）。作るかは MVP の後に決める `[assumed]`。
- **`returned`・`blocked` を送った人にどう知らせるか**: 決定。`returned` は「差し戻し」、`held` は「確認中」、`blocked` は「届けられませんでした」と見せ、当たった規則は見せない（ADR-0072 の D5・ADR-0069、§7 F-04）。
- **クローズドな手紙の審査**: OQ-003 は決定（対象とする・LLM には渡さない・厳格なアクセス制御、ADR-0072・§7 F-08）。
  通報された手紙はモデレーターが条件付きで 1 通だけ確かめてよい（OQ-043 → 決定、2026-11-19、ADR-0078・§7 F-08）。手紙を通報できるのは受取人だけ（ADR-0078 の D8）。
  手紙で止める内容と、止めた手紙の閲覧は OQ-052 → 決定（2026-11-20、ADR-0069）: 投函のときにルール表の手紙の項目に当て、当たったら 422 で送った人に確認を頼むかを聞き、
  頼まれた手紙（`held`）をモデレーターが `/api/v1/admin/held-letters` で確かめる（§7 F-04・F-08）。
  当たった手紙の扱いは OQ-076 → 決定（2026-11-21、ADR-0069）: 照合を `reject` と `review` の 2 段に分け、`reject` は 422 `letter_rejected` で確認に回さず、`review` は上の流れのまま。本文の絵文字は 400（§7 F-04）。
  当てる範囲は OQ-087 → 決定（2026-11-22、ADR-0069・ADR-0070・ADR-0071）: 絵文字の 400 と `reject` の段の 422（`content_rejected`）を手紙のほかの全ての書き込みにも当て（§2.4）、本当の情報に街の外の連絡先と自分から書くことを含める。
  照合の細部（段の置き方・連絡先の形・ポップアップと送れないときの文言・流量の制限の値など）は OQ-065（持ち越し）。
- **年齢**: 年齢による違いは作らない（OQ-063 → 決定、2026-11-20、ADR-0057）。年齢は住民の設定をそのまま使う（ADR-0041）。年齢の扱いは OQ-064 → 決定（2026-11-20、ADR-0093）: 登録で必須・変えられない・誕生日に進む・本人から手紙を受け取った住民にだけ見せる（§7 F-01・F-02）。
  誕生日は OQ-077 → 決定（2026-11-21、ADR-0093・ADR-0074）: 登録で必須（`MM-DD`）・変えられない・架空でよい・本人にだけ返す。新聞では知り合いの住民ごとの版の誕生日の欄にだけ載り（組 1・2 と一緒に作る、OQ-070）、API の経路は足さない。年齢の属性で何の表示が変わるかは OQ-078（持ち越し。暫定は作らない）。
- **一般的な流量の制限と CSRF 対策**: 流量の制限の値と対象の経路は決定（ADR-0088、security.md §3.5 の表）。CSRF 対策は security.md §3.5: トークンの要求（`Authorization: Bearer`）は ADR-0116 の D9 で決定（Cookie と両方ある要求・`Origin` が同じ起点でない要求を断る。M1、FR-130）。Cookie だけで認証して状態を変える要求は ADR-0123 で決定（`Origin` と独自ヘッダ `X-Requested-With` の検査。M2）。
- **管理者のロール定義**: OQ-031 は決定（住民とモデレーターの 2 つ、付与は運用者 CLI のみ、ADR-0020・security.md §4）。
- **認証の方式**: OQ-028 は決定（メールアドレス＋パスワード、ADR-0080・security.md §3）。確認・再設定・ログインの経路は §7 F-02。確認のリンクの期限と、確認が済まない登録が住所を押さえる期限は OQ-046 → 決定（2026-11-25、ADR-0087）: どちらも登録から 24 時間（§7 F-02 の認証の経路）。
- **複数の端末のセッション管理**: OQ-036 は決定（複数の端末で持てる、ADR-0116・security.md §3.3）。セッションの一覧と取り消し・再認証・パスワードとメールアドレスの変更・モデレーターの二要素認証の経路は §7 F-02。
- **プッシュ通知**: OQ-002 は決定（配達完了の通知を Web Push で送り、郵便の件数を含める。ADR-0076・§7 F-05）。
  OQ-042 も決定（新聞の通知「新聞が配達されました！」と手紙の通知「手紙が配達されました！（N通）」に分け、0 通の住民には手紙の通知を送らない。ADR-0035）。
  API の形は変わらない（購読の API だけ）。
- **新聞の中身**: OQ-051 → 決定（2026-11-20、ADR-0039）。登録の `interests`、興味の一覧と自分の興味の経路を足し、新聞の `{id}` を版にした（§7 F-02・F-06）。
  検索から興味を集めることは OQ-059 → 決定（2026-11-20、ADR-0045）: 段階 2 の過去の新聞の検索（`GET /api/v1/newspapers?q=`、§7 F-06）からだけ推し量り、推し量った興味を返す経路は作らない。住民が止められるかは OQ-072 → 決定（2026-11-21、ADR-0053）: 止められず、止める設定・推し量りを切る引数は作らない（§8）。知り合いの組は OQ-058 → 決定（2026-11-20、ADR-0074）: MVP では全住民を知り合い 0 の組として扱い、組 1・2 の住民ごとの版（誕生日の欄を含む、ADR-0074 の D9）は作らない（作る時期は OQ-070）。
  作るときも経路は足さず、住民ごとの版は本人だけが `{id}` で見られ、ほかの住民とモデレーターには 404。`edition_key` は返さない（ADR-0074 の D4）。
- **地図の印**: OQ-054 → 決定（2026-11-20、ADR-0084）。印のための経路は足さず、すでにある `me`・候補・住所録の応答を C1 が使う（§7 F-19）。
  手紙を出せる知り合いに相手の同意が要ることは OQ-066 → 決定（2026-11-20、ADR-0065）。地図の印を付けるエントリ（印に同意を求めるか）は OQ-071 → 決定（2026-11-20、ADR-0051）: 住所録のすべてのエントリに付け、`acquainted` で印を変えない（同意を求めない。ADR-0065 の D8）。
  空き家・入居の表示の範囲は OQ-079 → 決定（2026-11-21、ADR-0084）: 街のすべての家を全員にいつでも見せ、休眠は入居と示す。認証なしの `GET /api/v1/addresses/occupancy` を足した（§4・§7 F-19）。
  休眠を空き家にする判定と転送中の旧住所の示し方は OQ-088（持ち越し）。登録のときの選び方は OQ-080 → 決定（2026-11-21、ADR-0084 の D7）: 地図の候補の印を押すか一覧から選び、経路は足さない（§7 F-19）。空き家の印も押して選べることは OQ-089 → 決定（2026-11-22、ADR-0084 の D7・ADR-0082 の D3）: 登録の要求は候補かどうかを確かめず、割り当てられない住所は 409（§7 F-02）。
- **手紙の宛先**: OQ-066 → 決定（2026-11-20、ADR-0065）。手紙は知り合いにだけ出せ、知り合いでなければ 422 `not_acquainted`（§2.4・§7 F-04）。住所録の `acquainted` と 1 日 20 件の追加の上限を足した（§7 F-09）。
  掲示板の経路の中身は OQ-081 → 決定（2026-11-21、ADR-0065 の D7・D10〜D13・D15）: オープンは投稿ごと（`accepts_letters`、`PATCH /api/v1/board/posts/{id}` で切り替え）、オープンの投稿から `board_post_id` で足した住民だけが投稿者へ出せ、投稿者の住所は見せない（宛先は `address_book_entry_id`。§7 F-04・F-07・F-09）。投稿者は届いた手紙から `mailbox_item_id` で差出人を足し返し、差出人の住所も見せない（§7 F-03・F-09）。
  相互にならない住所録の追加は 429 `add_suspended` で止める（ADR-0066、§6・§7 F-09）。マッチング・商店・団体との手紙と転送のときの知り合いは OQ-082（持ち越し）。

---

## §10 FR / NFR との対応表

| FR / NFR | 対応する設計 |
|---|---|
| FR-008 | §7 F-01 `GET /profiles/{address}`（年齢は見せる条件のときだけ、誕生日は返さない、ADR-0093）・§7 F-02 `GET /me` |
| FR-011〜014 | §7 F-03 / F-04 |
| FR-017 | §8（既読・未読件数を返さない） |
| FR-018 | §7 F-04 `GET /letters/sent` |
| FR-021 | §7 F-05 `GET /delivery-schedule` |
| FR-028 | §1 原則 1・2・§7 F-05 通知の購読（送るのは worker、async.md J15。新聞と手紙の通知、ADR-0035） |
| FR-030 | §8（リアルタイム経路なし）・§7 F-03 |
| FR-038 | §8（いいね・反応なし） |
| FR-041〜044 | §7 F-07 |
| FR-050 | §7 F-07 `DELETE /board/posts/{id}` |
| FR-051〜057, FR-059 | §7 F-09 |
| FR-058 | §8（誰が住所録に登録しているか・申請の一覧・承認の経路を返さない、ADR-0065 の D3） |
| FR-121 | §2.4 F-04 の流れ・§5 の 422 `not_acquainted`・§7 F-04 の宛先の確認（ADR-0065 の D1・D5） |
| FR-122 | §7 F-09（`acquainted`・追加の同じ応答と 1 日 20 件・削除）・§7 F-07（掲示板の経路: `accepts_letters`・`PATCH /board/posts/{id}`・住所を見せない）・§7 F-09 の `board_post_id`・`mailbox_item_id`・`source`・§7 F-04 の `address_book_entry_id`・§7 F-03 の掲示板の経路の手紙の差出人・§8（ADR-0065 の D2〜D4・D6・D7・D10〜D13・D15） |
| FR-125 | §5 の 429 `add_suspended`・§6 の数え方（7 日の判定）・§7 F-09 の `POST` と `PATCH` と相互にならない追加の停止・§8（ADR-0066） |
| FR-124 | §2.4 F-04・F-07 の流れと手紙のほかの書き込み（形式の確認の 400）・§7 F-04 の本文の絵文字・§7 F-02 `PATCH /me`・§7 F-06 検索語・§7 F-07・F-08 `POST /reports`・F-09（ADR-0069 の D13・ADR-0070 の D2） |
| FR-126 | §2.4 F-07 の流れと手紙のほかの書き込み・§5 の 422 `content_rejected` と 429 の数え・§7 F-02 `PATCH /me`・§7 F-07 `POST /board/posts`・§7 F-08 `POST /reports`・§7 F-09 `POST` / `PATCH /address-book`（ADR-0070 の D3・D4） |
| FR-127 | §7 F-02（登録の `birthday`・`GET /me` の `birthday`・`PATCH /me` の 400）・§7 F-01（`GET /profiles/{address}` は `birthday` を返さない）・§8（誕生日を変える経路・誕生日で探す経路なし）・§9（ADR-0093 の D2〜D5。誕生日の欄は ADR-0074 の D9、経路は足さない） |
| FR-068 | §7 F-08 ブロック |
| FR-076〜080 | §7 F-08 通報・モデレーション（FR-078 は通報された手紙の取得と §7 F-04 の `blocked` の見せ方、ADR-0072） |
| FR-112 | §2.4 F-04 の流れ・§5 の 422（`letter_needs_review`・`letter_rejected`）・§7 F-04（`request_review`・投函のときの 2 段の照合・「確認中」）・§7 F-08（確認待ちの手紙の経路）（ADR-0069） |
| FR-094 | §7 F-02 `POST /api/v1/registrations`（年齢で登録を断らず、年齢確認・保護者の同意・年を含む生年月日の項目なし）・§7 F-02 の登録の項目の段落（年齢と誕生日を確かめる経路なし、年齢で応答・権限を変えない）（ADR-0027 の D1・D2・ADR-0041 の D2・D4・ADR-0057） |
| FR-113 | §7 F-01（`GET /profiles/{address}` の `age` の見せる条件）・§7 F-02（登録の `age`・`GET /me`・`PATCH /me` の 400）・§8（年齢を変える経路・年齢で探す経路なし）・§9（ADR-0041・ADR-0057・ADR-0093。誕生日は FR-127、表示の変化は OQ-078） |
| FR-091〜093 | §7 F-02 `DELETE /me`（再認証）・§2.4 退去の流れ・§7 F-02 の確認と再設定の経路（FR-091・FR-092、ADR-0080） |
| FR-098 | §7 F-02 のログイン・ログアウト・再認証・認証の経路（ADR-0116 の D1・D4・D5。Cookie だけの書き込みの検査は ADR-0123） |
| FR-100 | §7 F-02 `GET /sessions`・`DELETE /sessions/{id}`（ADR-0116 の D2・D3） |
| FR-099 | §7 F-03 `DELETE /mailbox/items/{id}` |
| FR-102 | §7 F-05 `PUT` / `DELETE /me/push-subscription`・`GET /notifications/public-key` |
| FR-105 | §1 原則 1・§7 F-03（`visible_at` の前は返さない）・F-04（「配達済み」は時間帯の終わりのあと）・F-05（時間帯だけを返す）（ADR-0035） |
| FR-103 | §7 F-19（画像は静的なファイルで経路なし、ADR-0083・ADR-0061） |
| FR-114 | §7 F-19（印に使う既存の経路の表、ADR-0084）・§8（位置・座標・画像を返す経路なし） |
| FR-115 | §4（認証なし）・§7 F-19 `GET /addresses/occupancy`（ADR-0084 の D10・D13〜D15・D18）・§5 の 429・§7 F-01（404 は変えない、D16）・§8（件数なし） |
| FR-108 | §7 F-06（自分の郵便受けに届いた版だけ、`edition_key` を返さない）・§8（版の一覧なし）（ADR-0039。住民ごとの版も同じ、ADR-0074 の D4） |
| FR-109 | §7 F-02（登録の `interests`・興味の一覧・`/me/interests`）・§7 F-06（過去の新聞の検索から推し量る、段階 2）・§8（ほかの住民の興味・件数・検索の履歴・推し量った興味を返す経路なし）（ADR-0039・ADR-0045） |
| FR-119 | §7 F-06 過去の新聞の検索 `GET /newspapers?q=`（段階 2、ADR-0045） |
| FR-110 | API なし（worker の J17 だけ、ADR-0039） |
| FR-111 | API なし（worker の J16 だけ。紙面は §7 F-06 で返す、ADR-0039） |
| FR-128 | 経路は足さない（画面の幅とタッチの操作の要求。ADR-0114 の D1・D2・ADR-0113 の D2） |
| FR-129 | 経路は足さない。C1 のモジュール（`src/client/api/`）が §7 の経路（住所の候補・入居の一覧・登録・`GET /me`）を呼び、画面の部品は API を直接呼ばない（ADR-0113 の D1・ADR-0115） |
| FR-130 | §4（`__Host-session` Cookie か `Authorization: Bearer` で認証する位置。両方ある要求と、同じ起点でない `Origin` は 401 `unauthenticated`）・§7 F-02 `POST /api/v1/session-tokens`（200 で `{"token":…}`。流量の制限はログインと同じ窓）・ログアウト・セッションの一覧と取り消し・再認証（ADR-0116 の D1・D8〜D11。退去での無効化は M6、ADR-0113 の D2） |
| FR-131 | この文書全体を契約の正本とする。§3 の「契約の版」（`1.0`。主版を経路の `/api/v1` の `v1` とそろえ、契約を変える変更で同じ変更で上げる）・§7 F-02 `POST /api/v1/registrations` の本文のキー。クライアントのモジュールの版は `src/client/api/contract.ts` の `API_CONTRACT_VERSION`（ADR-0113 の D1、TC-096） |
| NFR-004 | §7 F-04（送信済みの一覧と詳細 `GET /letters/sent`・`/sent/{id}` は送った人の手紙だけを返す。住所を見せないエントリ宛てでは宛先の住所を返さない）・§7 F-08（手紙の通報は受取人が自分の郵便受けの行でだけできる。本文を返すのは、通報された手紙 `GET /admin/reports/{id}/letter` と確認待ちの手紙 `GET /admin/held-letters/{id}` を 1 通ずつだけ。条件は、当事者でない・二要素認証を済ませている・`view_letter` を記録する。満たさなければ 404）（ADR-0072 の D4・ADR-0078 の D2・D8〜D10・ADR-0069 の D5） |
| NFR-013 | §4・§5 の 401 と 403・§7 F-02 の認証の経路（ADR-0080・ADR-0116） |
| NFR-019 | §4（admin 経路は二要素認証を済ませたセッションだけ）・§7 F-02 `/me/second-factor`（ADR-0116 の D6） |
| NFR-006 | §5（エラーに内部情報を返さない） |
| NFR-011 | §1 原則 5・§8 |
| NFR-014 | §4（認証の onRequest のフック・認証なし経路を 10 に限定） |
| NFR-047 | §3（メッセージは日本語のみ） |
| NFR-048 | §3（時刻は JST の ISO 8601） |
| NFR-051 | §2（API・DB・バッチの責務の分け方） |
| NFR-055 | ADR-0014（シンプルな形を選ぶ理由） |
| NFR-061 | §2.1（業務ロジックを DB のトリガーに置かない） |
