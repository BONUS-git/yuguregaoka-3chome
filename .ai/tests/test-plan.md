# テスト項目書（M1）

- 対象: `.ai/roadmap.md` §4 の `- M1:` の行の FR 22 件（FR-001, FR-002, FR-003, FR-007, FR-008, FR-009, FR-010, FR-091, FR-092, FR-094, FR-098, FR-100, FR-103, FR-113, FR-114, FR-115, FR-124, FR-127, FR-128, FR-129, FR-130, FR-131）と、`scripts/check.sh` の振る舞い（NFR-063。シェルのテストで確かめ、結果は `test-results/sh/`）と、M1 の TC が使うサーバーの部品（差し替えられる時計、NFR-048・NFR-061。KeyProvider の偽の鍵、NFR-016・FR-092。キューに積む口、NFR-061・FR-010・FR-091。worker のジョブの実行、NFR-061・FR-010・FR-091。流量の制限、NFR-013・FR-092。設定の読み込み、NFR-016。モックのメールのアダプタ、NFR-061・FR-091。J18 の確認のメール、NFR-061・FR-091）と、C1 の部品のテストの道具（NFR-063）。
- 根拠: `.ai/requirements.md`、`.ai/api.md` §5・§7 の F-01・F-02・F-19、`.ai/db.md` §2、`.ai/async.md` の J14・J18・§7、`.ai/security.md` §3・§4.2、各 ADR、M1 の図（`.ai/diagrams/m1-*.md`）。
- roadmap §4 の受け入れ条件 A-xx にかかわる TC は、確かめることの末尾に括弧で番号を書く。

## 決まり

- テストの名前に TC-NNN を入れる。Vitest の `test` / `it` の名前の頭に `TC-001 …` と書く。関数やファイルの名前にするときは `test_TC_001_…` の形にする `[assumed]`。
- `skip`・`todo` のテストは通っていないと数える。`check.sh` は JUnit XML に `skipped` があると失敗し、名前に TC-NNN のないテストも失敗にする（YGO-062）。
- テストの結果は JUnit XML で `test-results/junit.xml` に書く（`vitest.config.ts`。`test-results/` はコミットしない）。シェルのテスト（`test/sh/test_TC_NNN_….sh`）は `test-results/sh/<名前>.xml` に書き、testcase の名前の頭に `TC-NNN` を入れる。`check.sh` は、XML がない・testcase がない・名前に TC-NNN のない testcase がある、のどれでも失敗にする（YGO-072）。
- M1 の FR を確かめるテストは、どれもこの表の TC を持つ。1 つの TC を複数のテストに分けるときは、どのテストにも同じ ID を入れる。
- ID は `TC-` と 3 桁で、使い回さない。FR を足したら表の末尾に続きの番号で足す。
- どのテストも `sh scripts/check.sh` から、ネットワークなしで動かす（`.ai/environment.md` §4.1）。使うのは使い捨ての PostgreSQL（Unix ソケットだけ）・Fastify の `inject`・差し替えた時計。テストの準備（`test/setup.ts`）で、外への接続を失敗させる。
- メールは ADR-0033 のモックのアダプタで確かめる（外の SMTP には送らない）。
- 偽の値は `.ai/environment.md` §4.2 のとおり: メールは `test@example.invalid`、住所は `夕暮ヶ丘三丁目 2-5`、存在しない住所は `夕暮ヶ丘三丁目 99-1`、鍵は `EXAMPLE_KEY_DO_NOT_USE`（鍵輪の変数だけは `EXAMPLE_KEY_DO_NOT_USE:<用途>:<版>` をカンマで並べる。例 `EXAMPLE_KEY_DO_NOT_USE:email:1`、§3.3）、漏れを探す目印の文字列は `EXAMPLE_MARKER_DO_NOT_USE` `[assumed]`。
- TC-033 のテストは YGO-062 が土台の例として書く。土台のチケットが書く TC もある（TC-005 は YGO-103、TC-068 は YGO-077、TC-066 は YGO-072、TC-067 は YGO-076、TC-069 は YGO-080、TC-070 は YGO-085、TC-071 は YGO-081、TC-072 は YGO-082、TC-073 は YGO-084、TC-074 は YGO-093、TC-075 は YGO-083、TC-076 は YGO-131、TC-077 は YGO-096、TC-087 は YGO-143、TC-088・TC-089 は YGO-126、TC-090 は YGO-140、TC-098 は YGO-156）。ほかの TC のテストは FR のチケットで書く（チケットと TC の対応は `.ai/roadmap.md` §4 の土台のチケットの表と「M1 の FR のチケット」）。実装済みかどうかは `.ai/status.md` が示す。

## 種類

| 種類 | 中身 |
|---|---|
| 単体 | DB なし。関数と定義だけを確かめる |
| 結合 | 使い捨ての PostgreSQL を使い、DB の行を直接読む |
| API | Fastify の `inject` で経路を呼ぶ（DB あり） |
| ジョブ | worker のジョブ J14・J18 を、差し替えた時計で動かす |
| 部品 | C1 の画面の部品は Vitest と Testing Library で、`fetch` は差し替える。サーバーの部品（時計など）は Vitest だけで、ネットワークを使わずに動かす。DB を使うのはキューに積む口（TC-071）と worker のジョブの実行（TC-073）と流量の制限（TC-074）と J18 の確認のメール（TC-077）と J18 の使用中のメールアドレスの知らせ（TC-083）だけで、使い捨ての PostgreSQL を使う。部品の TC は、その部品を使う FR の TC には数えない（FR の TC の番号を部品のテストに付けない） |
| シェル | `check.sh` そのものの振る舞い。`test/sh/test_TC_*.sh` が一時ディレクトリに木を作り、写した `check.sh` を子のプロセスで動かす |

## 表

| TC | FR | 種類 | 確かめること |
|---|---|---|---|
| TC-001 | FR-001 | 結合 | 確認まで済ませた登録で、`residents`・`credentials`・`addresses`（active）・`tenancies`（is_current）が 1 行ずつでき、`GET /me` の住所とプロフィールが選んだ住所と合う |
| TC-002 | FR-001 | API | どの応答にも `residents.id` と `registered_tenancy_id` が出ない |
| TC-003 | FR-002 | 単体 | 住所のプールの住所が、どれも `^夕暮ヶ丘三丁目 [0-9]+-[0-9]+$` の形で、重複がなく、番・号の順に並ぶ。住所の解釈が、`夕暮ヶ丘三丁目 2-5` はプールにある、`夕暮ヶ丘三丁目 99-1` はプールにない、`""`・`夕暮ヶ丘三丁目` は解釈できない、を返す `[assumed]`（ADR-0110） |
| TC-004 | FR-002 | API | プールにない住所（`夕暮ヶ丘三丁目 99-1`）と解釈できない住所（`""`・`夕暮ヶ丘三丁目`）の登録が 400 `validation_failed` で、行も J18 も残らない |
| TC-005 | FR-003 | 結合 | `addresses.address_text` の UNIQUE と、`tenancies` の is_current の部分一意の制約に当たると挿入が失敗する |
| TC-006 | FR-003 | 結合 | 同じ住所を同時に登録すると 201 と 409 になり、負けた側の行と J18 が残らない（A-12） |
| TC-007 | FR-007 | API | 候補は `addresses` に行のない住所だけで、`vacant_*` の住所は候補に出ない |
| TC-008 | FR-007 | API | `vacant_*` の住所を選ぶと、active の住所と同じ本文の 409 になる |
| TC-009 | FR-008 | API | プロフィールの項目は `address`・`nickname`・`bio` だけで、顔写真がなくても登録と更新ができる |
| TC-010 | FR-008 | API | 空き家・行のない住所・存在しない住所のプロフィールが、どれも同じ本文の 404。セッションがなければ 401 |
| TC-011 | FR-008 | API | プロフィールの取得は住民ごとに 1 時間 60 回まで通り、61 回目が 429。本文に残りの数がなく、`Retry-After` もない（A-12） |
| TC-012 | FR-009 | API | ニックネームなしで登録でき、プロフィールでは `null`。`PATCH /me` で付けられ、`null` に戻せる |
| TC-013 | FR-010 | API | 候補は認証なしで 200、2 件以上で、件数の項目がない |
| TC-014 | FR-010 | API | 候補に含まれない、使われたことのない住所（`addresses` に行がない住所）を選ぶと 201 |
| TC-015 | FR-010 | API | active の住所を選ぶと 409 で、TC-006 の 409 と本文がバイト単位で同じ |
| TC-016 | FR-010 | API | 時計を差し替える。確認が済まない登録の住所は 23 時間 59 分とちょうど 24 時間では 409 で、行が増えない。24 時間を過ぎると、期限切れの登録の行（`auth_tokens`・`tenancies`・`addresses`・`credentials`・`residents`。`resident_interests` は M5、`gaps.md` G-089）を消して 201。同じメールアドレスで別の住所に登録し直すと、24 時間の中は行を作らずに 201、過ぎたあとは古い住所の行を消して新しい住所を割り当てる。確認が済んだ登録の住所は 24 時間を過ぎても 409（ADR-0087 の D5・ADR-0112） |
| TC-017 | FR-010 | ジョブ | 時計を差し替える。J14 が期限切れの確認が済まない登録を行ごと消し、`erasure_log` に書かない（どの表の行も増えない）。住所は `addresses` の行がなくなって候補に戻る（occupancy の `occupied: false` は TC-058 が確かめる）。確認が済んだ登録と 24 時間の中の登録は残し、期限を過ぎた確認のトークンは確認が済んだ登録のものも消え、期限の中のトークンは残る（`auth_tokens` は消した登録と期限切れのトークンの分だけ減る）。23 時間 59 分では何も消さない。もう一度動かしても何も変わらない。消せない登録（外部キー違反）が先頭にあっても、その登録を飛ばして残りの期限切れの登録を消し、ジョブは `completed` で終わって出力が数だけの `{ purged, skipped }` になる（ID・住所は入らない）。飛ばした登録ごとに `alert=retention_purge_skipped` の行が 1 行だけ出て、`resident_id` と例外の名前を含み、住所と例外のメッセージを含まない。飛ばした登録は次の回の J14 で消える（ADR-0087 の D4・D6・ADR-0117 の D6・ADR-0112、YGO-142・YGO-130） |
| TC-018 | FR-091 | API | 招待と紹介者の項目なしで 201 `{"status":"accepted"}`。住所・ID・`Set-Cookie` を返さない |
| TC-019 | FR-091 | 結合 | 201 のあと `email_verified_at` が NULL、`auth_tokens` が 1 行、J18 が 1 つ。400・409・429 では、どれもできない。429 は本文が読めない要求でも先に返り、読めない要求も数える。上限を超えて 429 にした読めない要求も数えに入り、1 日の規則に残る |
| TC-020 | FR-091 | API | 確認の前のログインは 401。モックのメールのアダプタが受けたリンクのトークンで `POST /api/v1/email-verifications` が 204 になり、そのあとログインが 200 |
| TC-021 | FR-092 | 単体 | パスワードの検査が 11 文字を拒み 12 文字を通す。漏えいの辞書の偽の語（`example-leaked-password-0001` `[assumed]`）と、大文字を混ぜたその変種を拒む。登録の経路も同じ関数で断り、400 `validation_failed` で行も J18 も作らない |
| TC-022 | FR-092 | 結合 | パスワードのハッシュが `$argon2id$` で始まる。DB のどこにもメールアドレスの平文がない。大文字を混ぜたアドレスでもログインできる（A-10） |
| TC-023 | FR-092 | API | アドレスがない・パスワードが違う・確認が済んでいない、のログインがどれも同じ本文の 401 |
| TC-024 | FR-092 | API | 確認のメールの送り直しと再設定の依頼が、どの場合も同じ 202 と同じ本文。J18 は送るときだけ積む。再設定の依頼のトークンの `expires_at` は発行から 30 分で、2 回依頼すると前の使っていない行は消える。再設定の依頼の J18 を worker で動かすと、モックのメールのアダプタに `/reset-password#token=` のリンク（住所を載せない）のメールが 1 通届き、送ったあと `mail_token_*` が NULL になる |
| TC-025 | FR-092 | API | 確認のトークンは登録から 24 時間で切れ、送り直しても延びない。消えた・使った・違うトークンは 400 `token_invalid`。期限を過ぎた登録への送り直しは 202 で、J18 を積まない |
| TC-026 | FR-092 | API | 再設定のトークンは 30 分で切れ（発行からちょうど 30 分は `token_invalid`、30 分の 1 秒前は通る）、1 回だけ使える（2 回目は `token_invalid`）。完了で 204（本文と `Set-Cookie` なし）、その住民の全セッションが消え（ほかの住民のセッションは残る）、新しいパスワードでログインでき、前のパスワードは 401。違うトークン・確認のトークン・空・257 文字は `token_invalid`。規則に合わない新しいパスワード（11 文字・1,025 文字・漏えいの辞書の語を大文字にした変種）は 400 `validation_failed` で、トークンは使われずセッションも消えない。同じトークンを同時に 2 回送っても 204 は片方だけ。退去を受け付けた住民のトークンは `token_invalid`（YGO-121） |
| TC-027 | FR-092 | API | 使用中のメールアドレス（確認済みと、24 時間の中の未確認の両方）での登録が、新しい登録と同じ 201 と同じ本文。行を作らず、選んだ住所は `occupied: false` のまま、J18 は `registration_attempt_notice` が 1 つだけ。行のある住所と組み合わせると 409 が先に出る。期限切れの登録のアドレスなら新しい登録になる |
| TC-028 | FR-092 | ジョブ | `.ai/async.md` §7 の J18 の行の確かめをすべて行う（ペイロードの形・トークンとアドレスの文字列がペイロードとログに出ないこと・送ったあと `mail_token_*`・`old_email_*` が NULL・2 回動かしても増えない・期限切れのトークンには送らない・再試行が尽きると最後の回にだけ `alert=mail_failed kind=<kind> auth_token_id=<id>`（`registration_attempt_notice` は `resident_id=<id>`）を 1 行書く・要求が巻き戻れば何も残らない・知らせの文面の分け方）。6 つの契機を本物の経路で動かす。テストは `test/test_TC_028_j18_mail_send_job.test.ts` |
| TC-029 | FR-092 | API | `PUT /me/email`: 再認証が要る。ほかの住民のアドレスでも 202。確認の前と後でログインできるアドレスが切り替わり、前のアドレスにリンクのない知らせが 1 通届く。1 時間 3 回を超えると 429 |
| TC-030 | FR-092 | API | `PUT /me/password`: 再認証が要る。12 文字未満は 400。変えると、今のセッションのほかが消える |
| TC-031 | FR-092 | API | `.ai/security.md` §3.5 の M1 の経路の規則のそれぞれで、上限の回は通り、上限＋1 回目が 429。400・401・404・409 の要求も数えに残る。本文を読む前に数え、上限＋1 回目は壊れた本文でも 400 でなく 429。表にない経路（`GET /me`・`PATCH /me`・`PUT /me/password`・`DELETE /sessions/current`・`GET /sessions`・`DELETE /sessions/{id}`）は既定の行で住民ごとに合わせて 300 回／5 分。認証が通らない要求は数えない。429 のログアウトはセッションを消さない。`rate_limit_buckets.key` は 32 バイトで平文がない。メールアドレスの大文字・小文字と、同じ IPv6 の /64 と、IPv4 射影と IPv4 は同じに数える。窓が変われば通る。HMAC の鍵を入れ替えると数えが始め直しになる（`.ai/environment.md` §8） |
| TC-032 | FR-092 | ジョブ | J14 が 1 日より前の `rate_limit_buckets` の行と期限切れの `auth_tokens` の行を消し、ほかの行を残す（境目は `<` で、ちょうど 1 日・ちょうど期限の行は残す）。時刻はジョブの始めに時計から 1 回だけ読み、DB の `now()` を使わない（時計を DB の実時間から遠い過去にして確かめる、ADR-0112）。1 行を消せなくても止めず、ジョブは `completed`、飛ばした行ごとに `alert=retention_purge_skipped table=<表>` の 1 行（key・ID・例外のメッセージなし）と出力の数が合い、次の回に消える。もう一度動かしても変わらず、1,000 件を超える行もすべて消える |
| TC-033 | FR-092 | 単体 | ルートの一覧に OAuth と WebAuthn の経路がない |
| TC-034 | FR-094 | API | 要求と応答のスキーマに、年を含む生年月日・保護者の同意・年齢確認の項目がない（A-12） |
| TC-035 | FR-094 | API | 年齢 0・15・40 の住民が、M1 の経路で同じ状態コードと同じ応答の形になる |
| TC-036 | FR-098 | API | セッションの Cookie に `__Host-` の接頭辞・`HttpOnly`・`SameSite=Lax`・`Secure`・`Path=/` があり、`Domain` がない。`sessions.token_hash` は SHA-256 で、Cookie の平文は DB にない。JWT の形の値がない |
| TC-037 | FR-098 | 結合 | 時計を差し替える。操作なしで 30 日、発行から 90 日で 401。`expires_at` の式が合う。`last_seen_at` は 1 時間ごとにだけ書く |
| TC-038 | FR-098 | API | 再認証: 10 分を過ぎると 401 `reauthentication_required` で何も変えない。違うパスワードは 401 `reauthentication_failed` でセッションは残る。正しいパスワードのあとは通る。15 分 10 回を超えると 429 |
| TC-039 | FR-098 | API | ログアウトでセッションの行が消え、同じ Cookie は 401 |
| TC-040 | FR-100 | API | 2 端末でログインすると一覧が 2 件。項目は `id`・`created_at`・`last_seen_at`・`current` だけで、`id` は Cookie の値とも `token_hash` とも違う |
| TC-041 | FR-100 | API | 再認証なしでほかの端末のセッションを取り消せる。ほかの住民の `id` と存在しない `id` は同じ本文の 404。`sessions` に IP と端末の情報の列がない |
| TC-042 | FR-103 | 単体 | 地図の土台の SVG の色がどれも R=G=B。script・`on*` の属性・外への参照がない。「番-号」の形の文字・住民・数がない |
| TC-043 | FR-103 | API | 住民 2 人とセッションなしで、土台がバイト単位で同じ。地図の経路は occupancy だけで、DB に地図の表がない（A-16） |
| TC-044 | FR-103 | 部品 | 地図を `<img>` で 1 枚出し、代替テキストがある。拡大・移動・検索がない。ログインしたあとの画面では、印を押しても何も起きない |
| TC-045 | FR-113 | API | 登録の年齢: なし・`-1`・`1000`・`1.5`・`"30"` は 400。`0` と `999` は 201（A-18） |
| TC-046 | FR-113 | API | `PATCH /me` に `age` か `birthday` があると 400 で、同じ要求のほかの項目も年齢と誕生日の 4 列も変わらない。書き換える経路がない。守り: セッションがなければ 401、`age` の 400 も既定の流量の制限（security.md §3.5）に数え、超えると 429 で何も変えない |
| TC-047 | FR-113 | 単体 | 年齢の計算: 登録の日には上がらない。JST の 0 時に上がる。2/29 の誕生日は、うるう年でない年は 3/1 に上がる。何年か過ぎれば、その回数だけ上がる |
| TC-048 | FR-113 | API | M1 ではほかの住民のプロフィールに `age` の項目がない。目印の年齢 `987` `[assumed]` が、`GET /me` のほかの応答・ログ・メール・ジョブのペイロードに出ない（security.md §2.5） |
| TC-049 | FR-113 | 単体 | 権限の規則の定義に、年齢の条件がない `[assumed]` |
| TC-050 | FR-114 | 単体 | 配置の定義と位置の関数が、すべての住所に番の区画の中の位置を 1 つ返し、プールにない住所には返さない |
| TC-051 | FR-114 | 部品 | 入居のあとの地図で自分の家が中心にあり、窓は土台の 2 倍。呼ぶ API が許された集合の中だけ |
| TC-052 | FR-114 | 部品 | 登録の画面で、候補の印と一覧の見出しが同じ。選択は 1 つの状態で、選んだ印は見分けられる。候補でない空き家を選ぶと、一覧のそばに住所が出る。呼ぶ API は `candidates` と `occupancy` を GET で 1 回ずつだけで、429 でも取り直さない（security.md §3.5、A-16 (9)(11)） |
| TC-053 | FR-114 | 部品 | Tab と矢印キーで印のあいだを移り、Enter と Space で選べる |
| TC-054 | FR-114 | 部品 | 登録が 409 なら決まった文を出し、選択を外し、候補と入居の一覧を取り直す |
| TC-055 | FR-114 | 部品 | 印の層に `on*` の属性がない。目印の文字列 `EXAMPLE_MARKER_DO_NOT_USE` と数が、印と代替テキストに出ない（A-16） |
| TC-056 | FR-115 | API | occupancy は認証なしで 200。全住所を番・号の数の順に並べ、項目は `address`・`occupied` だけ。セッションがあってもなくても同じ応答。`Cache-Control: no-store`・`Set-Cookie` なしで、件数・状態の値を返さない |
| TC-057 | FR-115 | API | active と dormant の住所は `occupied: true`、行なしと `vacant_*` は `false` |
| TC-058 | FR-115 | API | 要求のときの状態を返す（登録の直後は `true`、J14 が期限切れの登録を消したあとは `false`） |
| TC-059 | FR-115 | API | occupancy と candidates を合わせて IP ごとに 10 分 60 回まで通り、61 回目が 429（本文は api.md §5、`Retry-After` なし）。別の IP と次の窓は 200。流量の制限のないアプリは 500、DB のないアプリでも DB を読む前に 429 になる。書く経路（`POST` など）は 404 |
| TC-060 | FR-124 | 単体 | 絵文字の判定: Emoji_Presentation・U+FE0F・U+20E3・Emoji_Modifier・Regional_Indicator を含むと絵文字とする。顔文字と、U+FE0F なしの ★・♪・♥・☀・☎・✉・©・®・™ は通す |
| TC-061 | FR-124 | API | ニックネームと自己紹介（`PATCH /api/v1/me`）に絵文字があると 400 で、同じ要求のほかの項目も含めて何も変わらない。顔文字と ★ は 200。セッションがない・壊れた Cookie は本文が絵文字でも 401、同じ住民の 301 回目は絵文字の要求でも 429（401 と 429 は絵文字によらず先に返る） |
| TC-062 | FR-124 | 部品 | 入力欄に絵文字を打っても貼っても値に残らず、顔文字と ★ は残る |
| TC-063 | FR-127 | API | 登録の誕生日: なし・`13-01`・`02-30`・`04-31`・`4-1`・`""`・`401` は 400。`02-29` と `12-31` は 201（A-18） |
| TC-064 | FR-127 | API | `birthday` を返すのは `GET /me` だけ（本人の住所のプロフィールにも出ない）。目印の誕生日 `11-23` `[assumed]` が、ほかの応答・ログ・メール・ジョブのペイロードに出ない（security.md §2.5） |
| TC-065 | FR-127 | 部品 | 登録の画面に誕生日の注意書きと「年齢と誕生日はあとから変えられません」が出て、確かめるまで送れない |
| TC-066 | NFR-063 | シェル | `scripts/check.sh` は、`test/` に `*.test.ts` があり `package.json` がないとき、`test/` に `*.test.tsx`（C1 の部品のテスト）だけがあり `package.json` がないとき（YGO-131）、`src/` があり `package.json` がないときに、「package.json がないためテストを動かせない」を出して 0 以外で終わる。どちらもないときは、その段で止まらない（YGO-072、R-067） |
| TC-067 | NFR-063 | シェル | `scripts/check.sh` は、`migrations/*.sql` があり `package.json` がないとき、`initdb` がないとき、`initdb` の主版が `.ai/environment.md` §3.1 の PostgreSQL の行の主版（18）と違うときに、理由を出して 0 以外で終わる。`initdb`・`pg_ctl`・`psql` の主版がどれも 18 なら、道具と主版の段で止まらない（YGO-076） |
| TC-068 | FR-092, FR-113, FR-127 | 結合 | 住民と認証の 6 表（`migrations/0002_residents_auth.sql`）が `.ai/db.md` §2 のとおり: `residents` の年齢 0〜999・月 1〜12・日 1〜31 と月日の組み合わせ（2/29 は入り、2/30・4/31 は 23514）と 4 列の NOT NULL（23502）、`credentials` の (版, HMAC) の一意と TOTP の列の組の CHECK、`sessions`・`auth_tokens` の `token_hash` の一意、`auth_tokens` の `purpose` と対の列の CHECK、`staff_roles` の `role` の CHECK と PK、`rate_limit_buckets` の `ON CONFLICT` の数え、住民を指す外部キー（`tenancies.resident_id` を含む。ない住民は 23503、指す行のある住民の DELETE も 23503）、7 つの索引（TOTP の版は部分索引）。`sessions` に IP と端末の列がない（YGO-077） |
| TC-069 | NFR-048, NFR-061 | 部品 | 差し替えられる時計（`src/clock.ts`）: 偽の時計は決まった時刻を返し、`advance` と `set` で動かせ、返した `Date` を変えても時計は変わらない。負の量・NaN・Infinity・正しくない時刻は `RangeError` で断り、時刻を変えない。本物の時計は実時間を返す。JST の日付は UTC 15:00 で変わる。web の経路は `buildApp` に渡した時計で時刻を読み（省くと本物の時計）、ジョブのハンドラは `JobDeps` で受け取った時計で時刻を読む（YGO-080） |
| TC-070 | NFR-016, FR-092 | 部品 | KeyProvider の偽の鍵（`src/adapters/keys/`、ADR-0006・ADR-0021・`.ai/environment.md` §3.3）: 版ごとの鍵は鍵輪の項目 `EXAMPLE_KEY_DO_NOT_USE:<用途>:<版>` の SHA-256 の 32 バイト。2 つの版を持つ鍵輪でいま使う版を入れ替えても古い版の鍵を引け、鍵輪にない版は断る。返す鍵は写し。空・形の外・`EXAMPLE_KEY_DO_NOT_USE:` で始まらない・用途の違い・版が 1 以上の整数でない・版の重複・いま使う版が鍵輪にない、の鍵輪は `KeyringError` で問題をまとめて断り、メッセージに鍵の材料を出さない。web は `EMAIL_KEYRING` と `EMAIL_HMAC_KEYRING`、worker は `EMAIL_KEYRING` だけを持つ。`src/adapters/keys/` は `LETTER_KEYRING` を読まない（YGO-085） |
| TC-071 | NFR-061, FR-010, FR-091 | 部品 | ジョブを積む口（`src/jobs/enqueue.ts`、`.ai/async.md` §1 の 2・§5）: 呼び出し側のトランザクションの中で J18 `mail.send` を積むと、COMMIT の前は外の接続から見えず、COMMIT 後に `pgboss.job` に §5 の設定（`retry_limit` 5・`retry_backoff`・`retry_delay` 30・`expire_in` 300 秒）と `singleton_key` の行が住民の行と一緒にある。ROLLBACK では住民の行もジョブも残らない。`registration_attempt_notice` は同じ住民への 2 回目が `null` で行は 1 つ、別の住民は別の行。J14 `retention.purge` は `data` が空・キーが `retention.purge:<date>`・`retry_limit` 3・`expire_in` 7200 秒で、同じ日の 2 回目は `null`、別の日は別の行。余分な項目・ない `kind`・UUID でない ID・形の外の日付・ない名前のキューは `JobPayloadError` で積まず、メッセージに値を出さない。`pgboss.queue` に 2 つのキューが `stately` で入っている（YGO-081） |
| TC-072 | NFR-016 | 部品 | web と worker の設定の読み込み（`src/config.ts`、`.ai/environment.md` §8.1）: web と worker はそれぞれ §8.1 の自分の列の変数だけを名前で読み、env を列挙しない。必須の変数がないと `ConfigError` で止まり、ないものの名前をまとめて出すが、秘密の値は出さない。値の形の誤りはそれぞれの変数の名前で断り、正しい値では型のある値になる。worker の `MAIL_ADAPTER` は `mock`・`smtp_local` だけを受け付け、ない・空文字は `mock`、決まった値の外は変数の名前と受け付ける値を出して断り、`smtp_local` はアダプタがまだないことを出して断る。web は `MAIL_ADAPTER` を読まない。秘密の値を既定に持たない。相手のプロセスの秘密と `CLOCK_OFFSET` で断る条件は TC-090（YGO-082） |
| TC-073 | NFR-061, FR-010, FR-091 | 部品 | worker のジョブの実行（`src/jobs/runner.ts`・`src/worker.ts`、`.ai/async.md` §5・ADR-0100）: 積んだ J18 `mail.send` を `runOnce` で取ると、名前で登録したハンドラが中身・偽の時計の時刻・DB のプール・モックのメール・鍵の版・ジョブの情報（ID・名前・`retryCount`・`retryLimit`）を受け取り、ジョブは `completed`。J14 `retention.purge` を時計の JST の日付で積むと中身 `{}` でハンドラが動き `completed`。空のキューでは `null` でハンドラを呼ばない。ハンドラが投げるとジョブは `retry` で、出力は `{error: <例外の名前>}` だけ（メッセージを出さない）、直後の `runOnce` は `null`。登録していない名前・M1 の外の名前は取る前に `JobRunnerError` で断り、ジョブは `created` のまま。M1 の外の名前・関数でないハンドラの登録も断る。`buildWorker` は環境変数からモックのメール・`EMAIL_KEYRING` の鍵だけ（HMAC の鍵なし）・渡した時計をそろえて積んだジョブを動かし、`stop()` は 2 回呼んでも投げない。`PUBLIC_BASE_URL` がないと `ConfigError`。`start()` のあとに積んだジョブは動き、`stop()` のあとに積んだジョブは `created` のまま（YGO-084） |
| TC-074 | NFR-013, FR-092 | 部品 | 流量の制限（`src/rate-limit/`、ADR-0088・`.ai/security.md` §3.5・`.ai/db.md` §2 `rate_limit_buckets`）: 規則の定義が §3.5 の規則の表と経路・主体・上限・窓の幅で過不足なく合い、入居の一覧と候補は 1 つの規則を共有する。登録は同じ IP の 4 回目が 1 時間の規則に、1 日の 11 回目が 1 日の規則に当たる（UTC の 0 時で窓が変わる）。上限を超えた要求も数える。`key` は `HMAC-SHA-256(鍵, "<規則の名前>:<主体>")` の 32 バイトで平文を含まず、`window_start` は窓の始まり、`updated_at` は最後に数えた時刻。メールアドレスは大文字と小文字を同じに数え、IPv6 は /64、IPv4 はアドレスごと、IPv4 射影は IPv4 として数える。入居の一覧と候補を合わせた 61 回目が当たる。既定は住民 ID があれば住民ごと、なければ IP ごとで 301 回目が当たる。ログインでメールアドレスの規則が超えたあとも IP の規則を数える。呼ぶ側のトランザクションを ROLLBACK しても数えは残り、同時の 20 回で数えが欠けない。ない経路・要る主体がない・IP の形でない・UUID でない住民 ID・空の鍵は `RateLimitError` で断り、1 行も書かず、メッセージに値を出さない。`replyRateLimited` は 429 `rate_limited`（`api.md` §5 の形）で `Retry-After` を返さない（YGO-093。経路につないだ 429 は TC-019 ほかの FR の TC） |
| TC-075 | NFR-061, FR-091 | 部品 | モックのメールのアダプタ（`src/adapters/mail/`、ADR-0033）: 送った宛先・件名・本文を送った順に記録し、テストから読める。送ったあとに元の値や記録の写しを変えても記録は変わらず、`clear` で空になる。送るときに外への接続を開かず、ネットワークのモジュールを import しない。`MAIL_ADAPTER` がない・`mock`・空文字のとき、選択がモックのアダプタを返し、選ぶたびに別のアダプタで記録が混ざらない。`smtp_local` の選択はアダプタがまだないことを出して失敗する（YGO-083。モックを使う確認の完了は TC-020） |
| TC-076 | NFR-063 | 部品 | C1 の部品のテストの道具（YGO-131）: `*.test.tsx` のテストが jsdom で動き、React の部品を描いて Testing Library で読め、差し替えた `fetch` で動かせ、外への接続は失敗のまま。テストのファイルの中の小さな部品だけを使い、画面を作らない |
| TC-077 | NFR-061, FR-091 | 部品 | J18 `mail.send` の `email_verification`（`src/jobs/handlers/mail-send.ts`、`.ai/async.md` §4 J18・ADR-0087・ADR-0117 の D7）: 登録が積んだ J18 を worker で動かすと、モックのメールのアダプタが登録のメールアドレスに 1 通だけ受け、本文のリンク（`PUBLIC_BASE_URL` の `/verify-email#token=<トークン>`）のトークンの鍵付きハッシュが `token_hash` に当たり、期限が `expires_at` の JST で載り、住所・年齢・誕生日が載らない。送ったあと `mail_token_*` が NULL でジョブは `completed`。同じ行の J18 をもう一度動かしても増えない。登録からちょうど 24 時間・使った・`purpose` が `kind` と違う行には送らずに `mail_token_*` を NULL にし、24 時間の 1 ミリ秒前なら送る。`auth_tokens` にない ID は送らずに成功で終わる。アダプタが投げるとジョブは `retry`、出力は例外の名前だけで、`mail_token_*` は残る。ジョブの `data`・`output` とログにトークンとメールアドレスが出ない。決まった 5 種類のほかの `kind` をハンドラに直接渡すと（積む口は断るので）`MailKindNotImplementedError` で失敗し、送らず `mail_token_*` も変えない（YGO-096。`registration_attempt_notice` は TC-083。リンクで確認を済ませるのは TC-020、再試行が尽きたときの `mail_failed` は TC-028） |
| TC-078 | FR-009, FR-008 | API | `PATCH /api/v1/me` の守り（api.md §7 F-02、security.md §3.5 の既定の行、YGO-110）: セッションがない・壊れた Cookie は本文によらず（読めない本文も）401 で何も変えない。本文がオブジェクトでない・空・知らないキー（`age`・`birthday`・顔写真の項目を含む）・値が `null` でも文字列でもない・空文字・空白だけ・上限（`nickname` 30・`bio` 400 コードポイント）を超える・制御文字（`bio` の改行 `\n` は除く）・対になっていないサロゲートは 400 `validation_failed` で何も変えない。上限ちょうど（サロゲートの対の文字でも）と `bio` の改行は通る。同じ住民の 301 回目（300 回／5 分）は 429 で、本文に残りの数がなく `Retry-After` もなく、何も変えない。ほかの住民は別に数え、窓が変われば戻る（絵文字の 400 は TC-060・TC-061、`age`・`birthday` の 400 の確かめは TC-046） |
| TC-079 | FR-098 | API | 再認証とログアウトの経路の守り（security.md §3.4・§3.5、ADR-0116 の D5、api.md §7 F-02、YGO-115）: `POST /api/v1/sessions/current/reauthentication` は、Cookie がない・壊れた・切れたセッションなら本文によらず 401 `unauthenticated` で、流量の制限に数えない。400 になる要求（読めない本文を含む）も住民ごとの規則に数え、11 回目は正しい本文でも 429 で再認証の時刻を書かない（流量の制限が本文の確かめより先）。再認証の要る経路では、Cookie がなければ `reauthentication_required` でなく 401 `unauthenticated`（認証が先）で、再認証が古いままでもその経路の流量の制限を超えれば 429（流量の制限が再認証より先）。`DELETE /api/v1/sessions/current` は、Cookie がない・壊れたなら 401 で行を消さず数えない。既定の規則（住民ごと 300 回／5 分）を使い切ったあとは 429 で、行は残り Cookie を消さない。窓が変われば消せる |
| TC-080 | FR-100 | API | セッションの一覧と取り消しの経路の守り（security.md §3.4・§3.5 の既定の行、ADR-0116 の D3、api.md §7 F-02、YGO-116）: `GET /api/v1/sessions` と `DELETE /api/v1/sessions/{id}` は、Cookie がない・壊れた・切れたセッションなら 401 `unauthenticated` で、流量の制限に数えず行を消さない。Cookie がなければ存在しない `id` でも 404 でなく 401（認証が先）。既定の規則（住民ごと 300 回／5 分）を使い切ったあとは、どちらも 429 で行は残り Cookie を消さない。窓が変われば 200・204 に戻る。形の違う `id`（ハイフンつきの UUID でない・長い値）は同じ本文の 404 `not_found` で行を消さない。大文字の UUID は正しい `id` として消せる |
| TC-081 | FR-092 | API | 確認のメールの送り直しと再設定の依頼の経路の守り（security.md §3.5、ADR-0080 の D4、ADR-0088 の D3、api.md §7 F-02、YGO-120）: `POST /api/v1/email-verification-requests` と `POST /api/v1/password-reset-requests` のそれぞれで、同じ IP の 10 回までは通り（読めない本文・JSON でない Content-Type・400 の要求も数える）11 回目は 429 `rate_limited`。IP を変えても同じメールアドレス（大文字にしたものも同じ）の 4 回目は 429 で、429 の本文は住民がいてもいなくても同じ。本文がオブジェクトでない・`email` がない・文字列でない・形が違う（`@` がない・前後の空白）・255 文字は 400 `validation_failed`（254 文字は 202）。400 と 429 では `auth_tokens` の行も J18 も増えない。窓が変われば 202 に戻る |
| TC-082 | FR-092 | API | 再設定の完了の経路の守り（security.md §3.5・§6.1、environment.md §8.1、ADR-0088 の D3、api.md §7 F-02、YGO-121）: `POST /api/v1/password-resets` は、同じ IP の 20 回までは通り（読めない本文・JSON でない Content-Type・400 の要求も数える）21 回目は正しいトークンでも 429 `rate_limited` で、トークン・パスワード・セッションは変わらない。別の IP からは同じトークンで 204、窓が変われば元の IP でも 204 に戻る。本文がオブジェクトでない・`token` か `password` がない・文字列でないは 400 `validation_failed` で何も変えない。DB・流量の制限・トークンの署名鍵のどれかが欠けたアプリでは 500 `internal` |
| TC-083 | FR-092 | 部品 | J18 `mail.send` の `registration_attempt_notice`（`src/jobs/handlers/mail-send.ts`、`.ai/async.md` §4 J18・ADR-0117 の D8、YGO-122）: ペイロード `{kind, resident_id}` の J18 を worker で動かすと、モックのメールのアダプタがその住民のメールアドレスに 1 通だけ受ける。本文は送るときの `credentials.email_verified_at` で分かれ、確認が済んだ住民には再設定の依頼の案内を、確認が済まない登録には確認のメールの送り直しの依頼と 24 時間で消えることの案内を載せ、再設定の案内を載せない。どちらもリンク・トークン・住所・ニックネーム・年齢・誕生日・要求の IP を載せない。資格の行がない `resident_id` と退去を受け付けた住民（`residents.deleted_at` あり）は送らずに成功で終わる。アダプタが投げるとジョブは `retry`。ジョブの `data`・`output` とログにメールアドレスが出ない（積むことと応答は TC-027、再試行が尽きたときの `mail_failed` と文面の分け方の全体は TC-028） |
| TC-084 | FR-092 | API | メールアドレスとパスワードの変更の経路の守り（security.md §3.4・§3.5・§6.1、environment.md §8.1、ADR-0088 の D3、ADR-0116 の D5、api.md §7 F-02、YGO-124）: `PUT /api/v1/me/email` と `PUT /api/v1/me/password` は、認証 → 流量の制限 → 再認証 → 本文の順に確かめる。Cookie がない・壊れた・切れたセッションは本文によらず 401 `unauthenticated` で流量の制限に数えない。再認証が古ければ本文が違っても 401 `reauthentication_required`。`PUT /me/email` の住民ごと 3 回／1 時間は、読めない本文・JSON でない Content-Type・400 の要求・再認証の古い要求も数え、4 回目は正しい本文でも 429 `rate_limited` で `auth_tokens` の行も J18 も作らない。`PUT /me/password` は既定の行（住民ごと 300 回／5 分、表にない経路と合わせて数える）を超えたら 429 で何も変えず、窓が変われば 204 に戻る。本文がオブジェクトでない・`email` が形に合わない（255 文字以上を含む）・`password` が文字列でないは 400 `validation_failed` で何も変えない。DB・流量の制限・鍵・積む口・トークンの署名鍵のどれかが欠けたアプリでは 500 `internal`（`POST /api/v1/email-verifications` も鍵か積む口が欠ければ 500） |
| TC-085 | FR-010 | API | 住所の候補の経路の流量の制限（security.md §3.5、ADR-0088、api.md §5・§7 F-01、YGO-137）: `GET /api/v1/addresses/candidates` は同じ IP の 60 回（10 分以内）までは 200 で候補を返し、61 回目は 429 `rate_limited`（api.md §5 の本文、`Retry-After` なし）。別の IP は 200 のまま。上限を超えた要求も数え、窓が変われば 200 に戻る。流量の制限が欠けたアプリでは 500 `internal`（入居の一覧と合わせて数えることは TC-059） |
| TC-086 | FR-092, FR-010 | API | HMAC の鍵の入れ替えのあいだの使用中のメールアドレス（db.md §2、environment.md §8.3、ADR-0021、ADR-0080 の D4、YGO-138）: 偽の鍵の KeyProvider で、HMAC の鍵輪が版 1 だけのアプリと版 1・2（今は版 2）のアプリを同じ DB につなぐ。版 1 で入った確認が済まない登録（24 時間の中）・確認済みの住民と同じメールアドレス（大文字の形を含む）を版 2 のアプリで別の住所に登録すると、新しい登録と同じ 201 と同じ本文で、`set-cookie` がなく、どの表の行も増えず、選んだ住所に行ができず、`email_verification` の J18 も増えない。版 1 の確認が済まない登録が 24 時間 1 分を過ぎていれば、古い行を消して版 2 の HMAC で新しい登録になる。版 1 の住民のアドレスへのメールアドレスの変更の要求は `email_change` の行を作らない（持ち主への知らせを積むことは TC-027） |
| TC-087 | NFR-063 | シェル | `scripts/check.sh` は、`.ai/roadmap.md` §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表の行で、その行の TC の列の最初の「（」より前の TC（その行のチケットが受け持つ TC。括弧の中の TC は読まない）のどれかを名前に含むテストが `test/` にあるのに、その行の前に要るチケットの列の YGO-NNN のどれかが 2 行目で `状態: done` でない（`状態: open` など）とき、または前に要るチケットのファイル（`.ai/tickets/YGO-NNN-*.md`）がない・2 つ以上あるとき、2 行目が `状態:` の行でないときに、その行のチケットと前に要るチケットの ID を出して 0 以外で終わる。前に要るチケットがどれも `状態: done` の行と、前に要るチケットの列が `—` の行と、TC のテストがない行と、テストがあるのが括弧の中の TC だけの行では、この段で止まらない（G-099、R-084、YGO-143） |
| TC-088 | NFR-063 | シェル | `scripts/check.sh` は、`.ai/roadmap.md` §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表の行で、TC の列の最初の「（」より前の TC のテスト（`test/test_TC_NNN_*`・`test/sh/test_TC_NNN_*`）がどれもあるのに、その行のチケットの 2 行目が `状態: open` のときに、そのチケットの ID を出して 0 以外で終わる。TC のテストがあるのに表がないとき、テストがそろった行のチケットのファイルがない（または 2 つある）とき、その 2 行目が `状態:` の行でないときも 0 以外で終わる。テストが一部欠けている行・チケットが `状態: done` の行・テストがあるのが括弧の中の TC だけの行では、この段で止まらない（R-083、YGO-126） |
| TC-089 | NFR-063 | シェル | `scripts/check.sh` は、`test/` の `test_TC_NNN_<題>` の `<題>`（`.test.ts`・`.test.tsx`・`.sh` を除いた名前）が同じファイルが 2 つ以上あるとき（TC の番号を変えたときに古い写しが残った形、`.test.ts` と `.test.tsx` の組を含む）に、そのパスを出して 0 以外で終わる。題が違えば、この段で止まらない（R-083、YGO-126） |
| TC-090 | NFR-016 | 単体 | 相手のプロセスの秘密と本番の時計のずらしで起動を断る（`src/config.ts`）: `loadWebConfig` は worker の列の秘密（`LLM_API_KEY`・`VAPID_PRIVATE_KEY`・`NEWS_SOURCE_CREDENTIALS`・`MAIL_SERVICE_CREDENTIALS`）、`loadWorkerConfig` は web の列の秘密（`SESSION_SIGNING_KEY`・`RESET_TOKEN_SIGNING_KEY`・`RATE_LIMIT_HMAC_KEY`・`EMAIL_HMAC_KEYRING`）が空でなく設定されていれば `ConfigError` で断る。`APP_ENV` が `staging`・`production` で `CLOCK_OFFSET` があれば web・worker とも断る。複数あれば 1 つのエラーにまとめて出す。エラーには変数の名前を出し、値は出さない。空文字は設定なしと同じで断らない（`.ai/environment.md` §8.1・`.ai/security.md` §6.1・`.ai/roadmap.md` A-07 の (2)(3)）（YGO-140・YGO-144） |
| TC-092 | FR-128, NFR-049 | 部品 | スマホの幅とタッチの操作（ADR-0113 の D2・ADR-0114 の D1・D2、YGO-160（YGO-149 の子 H）。道具は YGO-131 の Testing Library と jsdom）。対象の画面は M1 の C1 の画面のすべて: 登録の画面（候補の一覧・地図の候補の印と空き家の印・入居の層・プロフィールの入力欄）と地図の画面（自分の家の印・入居の層）。幅は 360px（`window.innerWidth` を 360 にし、`matchMedia` を差し替える）。タッチの操作はタップと縦のスクロール。(1) 幅 360px で、どちらの画面も描け、候補の一覧の項目・候補の印・空き家の印・送信のボタンをタップ（`pointerType: "touch"` の pointer のイベントと click）で選べ・押せ、一覧と地図の選択が 1 つの状態のまま（ADR-0084 の D7）。(2) 画面の部品の要素が 360px を超える固定の幅（px の `width`・`min-width`）を持たない。(3) 地図にドラッグ・ピンチ・ホイールの処理がなく、タッチのイベントで地図の表示の窓が変わらない（ADR-0083 の D1 (a)）。(4) web の入口の HTML の viewport が `width=device-width` を含み、`user-scalable=no`・`maximum-scale` を含まない。jsdom で描画を確かめられないこと（実際に横にはみ出さないこと・指での縦のスクロール・押せるところの 24×24 CSS px）は、下の「手動の確かめ」の節の MC-001〜MC-003 でマスターが確かめる |
| TC-093 | FR-129 | 部品 | UI から独立したクライアントのモジュール（`src/client/api/`。ADR-0113、YGO-158（YGO-149 の子 F）。道具は YGO-062 の Vitest）: モジュールが M1 の画面の使う経路（候補・入居の一覧・登録・`GET /me`）を呼ぶ関数と入力の検査を持ち、`fetch` を差し替えて、要求のメソッド・パス・本文と、応答の読み分け（成功・400 `validation_failed`・409・429 `rate_limited`）を確かめる。画面の状態の移り変わり（登録の 409 で選択を外して候補と入居の一覧を取り直す・ほかの失敗では選択を残す、地図の画面と住所の選択の読み込みの結果）もモジュールで確かめる。モジュールのファイルが `react`・`react-dom` を import せず、`document`・`window` を参照しない（jsdom なしの環境で読み込める）。画面の部品のファイルが `fetch` を直接呼ばない |
| TC-094 | FR-130, NFR-013 | API | トークンで認証が通る・断る条件（ADR-0113、ADR-0116 の D1・D8〜D10、YGO-157（YGO-149 の子 E））: `POST /api/v1/session-tokens`（本文はログインと同じ `email`・`password`）で発行したトークン（200 の本文 `{"token":"<値>"}`。`Set-Cookie` がない）を `Authorization: Bearer <値>` のヘッダで渡すと、Cookie なしで `GET /api/v1/me` などの認証の要る経路が同じ住民として通り、`PATCH /api/v1/me` などの状態を変える要求も `Origin` なしか要求の `Host` と同じ起点の `Origin` で通る（独自ヘッダは要らない）。発行の失敗はログインと同じ（パスワードが違う・確認が済んでいないは同じ本文の 401 `unauthenticated`）。トークンの要求でのログアウトは 204 で `Set-Cookie` を返さない。操作なし 30 日・発行から 90 日を過ぎたトークン、セッションの一覧から取り消した・ログアウトした・パスワードの再設定と変更で無効にしたセッションのトークン、壊れた・知らないトークン、`Bearer <値>` の形でない `Authorization` は、どれも同じ本文の 401 `unauthenticated`。再認証の要る操作は、そのトークンのセッションで直近 10 分以内に再認証したときだけ受け、古ければ 401 `reauthentication_required`。DB にトークンの値そのものがない。退去での無効化は M6（下の「M1 の外の TC」の退去の行） |
| TC-095 | FR-130, NFR-013 | API | トークンの経路の守り（`security.md` §3.4・§3.5、ADR-0116 の D5・D8・D9・D11、YGO-157（YGO-149 の子 E））: 発行の経路 `POST /api/v1/session-tokens` は、ログイン（`POST /api/v1/sessions`）と同じ規則・同じ窓で合わせて数え（`security.md` §3.5 の表のログインとトークンの発行の 2 行）、同じメールアドレスでログインと発行を合わせて 10 回（15 分）までは通り 11 回目は 429 `rate_limited` でセッションを作らない。同じ IP では合わせて 50 回までで 51 回目が 429。窓が変われば戻る。トークンでの要求は Cookie のセッションと同じに住民ごとに数え（既定の行・再認証の 10 回／15 分）、超えれば 429 で何も変えない。認証 → 流量の制限 → 再認証 → 本文の順（§3.4）がトークンでも同じ。CSRF（ADR-0116 の D9）: `Authorization: Bearer` と `__Host-session` Cookie が両方ある要求（どちらも有効でも）と、トークンでの要求で `Origin` が要求の `Host` と同じ起点でないもの（別のホスト・`http` のスキーム・`Origin: null`）は、`GET` でも状態を変える要求でも 401 `unauthenticated` で、何も変えず（両方ある要求ではどちらのセッションの行も残る）、流量の制限に数えない。`Authorization` だけで `Origin` がないか同じ起点の要求は通る（Cookie だけで認証する要求の CSRF は M2 の TC。`.ai/gaps.md` の G-093 の (b)）。トークンの値が応答の本文（発行のときを除く）・ログ・ジョブの `data` に出ない |
| TC-096 | FR-131 | 部品 | API の契約の版（ADR-0113、YGO-159（YGO-149 の子 G）。道具は YGO-062 の Vitest）: `.ai/api.md` に契約の版が 1 つ書かれ、その主版が経路の `/api/v1` の `v1` と同じで、クライアントのモジュール（FR-129）が持つ版の値と同じ。モジュールが呼ぶ経路のメソッドとパスが、どれも `.ai/api.md` の経路の一覧にあり、`fetch` を差し替えて送る要求の項目が `.ai/api.md` のその経路の要求の形にない項目を含まない |
| TC-097 | FR-092 | API | 使用中のメールアドレスでの登録の応答（`POST /api/v1/registrations`、api.md §5・§7 F-02、security.md §3.1・§3.5、ADR-0117 の D8・ADR-0080 の D4・ADR-0088、YGO-122）: 確認が済んだ住民・確認が済まず登録から 24 時間の中の登録・使われていないメールアドレスで、状態（201）・本文のバイト・`date` のほかのヘッダが同じで、`Set-Cookie` がない。大文字の形の使用中のメールアドレスでも同じ。使用中なら `rate_limit_buckets` のほかのどの表の行も増えず、選んだ住所に行ができず、別のメールアドレスでその住所に登録できる。400 と 409 はメールアドレスの確かめより先で、使用中かどうかで応答が変わらない。使用中のメールアドレスの要求も同じ IP の 1 時間 3 回・1 日 10 回（上限を超えた要求も数える）に数えられ、超えた 429 `rate_limited` の本文は使用中かどうかで同じで `Retry-After` がなく、行を作らない。1 時間の窓・1 日の窓が変われば 201 に戻る（J18 を積むことは TC-027） |
| TC-098 | NFR-063 | シェル | `scripts/check.sh` は、`.ai/tickets/` のチケットのうち 2 行目が `状態: open` で 3 行目が `M: M1` のものの ID が、`.ai/roadmap.md` §4 の「M1 の土台のチケット」と「M1 の FR のチケット」の表のどちらの行の最初の列にもないとき、その ID を出して 0 以外で終わる。2 行目が `状態: done` のチケット・3 行目が M1 でないチケットは読まない。M1 の open のチケットがあるのに `roadmap.md`・表の見出し・表の行がないとき、行が M1 の表の外にだけあるときも 0 以外で終わる。M1 の open のチケットにどれも行があれば、この段で止まらない（G-101、YGO-156） |

## M1 の外の TC

M1 の FR にかかわるが、roadmap §4 で M1 の外にある振る舞い。その M を今の M にするときに TC を足す。

| 向かう M | 振る舞い |
|---|---|
| M2 | 地図の知り合いの家の印 |
| M3 | ほかの住民に年齢を見せる条件 |
| M4 | TOTP の経路と admin の経路 |
| M4 | 絶対NG の 422 `content_rejected` |
| M6 | 退去（`DELETE /me`・J7。退去で Cookie とトークン（FR-130）の両方のセッションが無効になること） |

## 手動の確かめ

jsdom では描画（実際のレイアウトと指の操作）を確かめられない要求。無人のジョブは実機を使えないので、確かめるのはマスター。ジョブは結果を書かず、マスターが当てる M の段階を進めるときに確かめる（NFR-088、ADR-0099）。`check.sh` の対象の外 `[assumed]`。ジョブが確かめるもの（TC-092）とは分ける。

| 項目 | 要求 | 確かめること | 確かめる人 | 当てる M |
|---|---|---|---|---|
| MC-001 | FR-128, NFR-049 | 幅 360px（CSS px）のスマホのブラウザで、登録の画面と地図の画面が横のスクロールなしに収まる（TC-092 の (2) を補う） | マスター | M1 |
| MC-002 | FR-128, NFR-049 | 同じ 2 つの画面を指での縦のスクロールで下まで動かせ、地図はドラッグとピンチで動かない | マスター | M1 |
| MC-003 | FR-128 | 同じ 2 つの画面の押せるところ（ボタン・一覧の項目）が、どれも 24×24 CSS px 以上（ブラウザの開発者の道具で大きさを読む） | マスター | M1 |
