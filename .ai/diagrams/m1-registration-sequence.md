# M1 の主な流れ: 地図で住所を選んで登録し、確かめてログインする（シーケンス図）

M1 の中心の一続き（候補と入居を見る → 地図で選ぶ → 登録 → メールの確認 → ログイン → 地図で自分の家を見る）。経路と状態コードは `api.md` §7 F-01・F-02・F-19。

- FR: FR-001, FR-002, FR-007, FR-010, FR-091, FR-092, FR-094, FR-098, FR-103, FR-113, FR-114, FR-115, FR-124, FR-127, FR-129, FR-130
- ADR: 0030, 0033, 0062, 0070, 0080, 0082, 0083, 0084, 0087, 0088, 0093, 0113, 0115, 0116, 0117
- 確かめた M: M1

```mermaid
sequenceDiagram
    actor V as 訪問者
    participant C1 as C1 画面の部品（React）
    participant CM as C1 クライアントのモジュール（src/client/api/）
    participant C2 as C2 API（web）
    participant C3 as C3 居住者と住所
    participant C7 as C7 PostgreSQL
    participant C4 as C4 worker（メールのアダプタ）
    participant X as ブラウザの外のクライアント（WebView のアプリなど）

    V->>C1: 登録の画面を開く
    C1->>CM: loadAddressPicker()
    CM->>C2: GET /api/v1/addresses/candidates（認証なし）
    C2->>C3: 使われたことのない住所から候補を選ぶ（ADR-0062）
    C2-->>CM: 200 候補
    CM->>C2: GET /api/v1/addresses/occupancy（認証なし）
    C2->>C7: SELECT address_text, status IN ('active','dormant') FROM addresses
    C2->>C3: プールの定義と突き合わせ、番・号の順に並べる
    C2-->>CM: 200 住所と occupied だけ（件数なし）
    CM-->>C1: 応答を読み分けた画面の状態（loading・error・ready）
    C1-->>V: 共有の地図に候補の印・空き家の印・入居の層を重ねる
    V->>C1: 候補の印か空き家の印を押す（または一覧から選ぶ）<br/>年齢・誕生日・メールアドレス・パスワードを入れる
    C1-->>V: 「年齢と誕生日はあとから変えられません」を示して確かめる
    C1->>CM: register(入力)
    CM->>CM: validateRegistrationInput（落ちたら C2 を呼ばず invalid_input を返す）
    CM->>C2: POST /api/v1/registrations（address・age・birthday・email・password）
    C2->>C7: 流量の制限を別のトランザクションで先に数える（rate_limit_buckets。IP ごとに 3 回／1 時間・10 回／1 日。超えたら 429、ADR-0088）
    C2->>C2: 形式・絵文字・age 0〜999・birthday MM-DD を検証（違えば 400）
    alt プールの静的な定義にない住所
        C2-->>CM: 400 validation_failed
        CM->>CM: registrationTransitionOf（error → 選択を残し、取り直さない）
        CM-->>C1: 移り変わり（error）
    else 行のある住所・同時の登録に負けた
        C2->>C3: 住所を割り当てる（候補かどうかは確かめない）
        C3->>C7: 同じ住所・同じメールアドレスの、確認が済まず 24 時間を過ぎた登録を先に消す（ADR-0087 の D5）<br/>INSERT addresses が address_text の UNIQUE に当たる → ロールバック
        C2-->>CM: 409 conflict
        CM->>CM: registrationTransitionOf（conflict → 選択を外し、候補と入居の一覧を取り直すと決める、ADR-0084 の D7）
        CM-->>C1: 移り変わり（conflict・clearSelection・reload）
        C1-->>V: 決まった文を出し、選択を外す
        C1->>CM: loadAddressPicker()（候補と入居の一覧を 1 回ずつ取り直す）
    else メールアドレスが使用中（確認が済んだ住民か、確認が済まず 24 時間の中の登録、ADR-0117 の D8）
        C2->>C2: パスワードを Argon2id でハッシュにする（新しい登録と同じに計算し、時間で分けない）
        C2->>C3: 住所を割り当てる（候補かどうかは確かめない）
        C3->>C7: 同じ住所・同じメールアドレスの期限切れの登録を先に消す（ADR-0087 の D5。期限切れはここで消えるので当たらない）<br/>住所の確かめのあと credentials.email_hmac が当たる → 住所の割り当てを戻す（どの行も作らず、住所を押さえない）<br/>同じメールアドレスの同時の登録に UNIQUE で負けたときはロールバックし、別のトランザクションで積む<br/>J18 mail.send（kind は registration_attempt_notice と resident_id だけ）を jobs に積む（async.md §4 J18、T-03）
        C2-->>CM: 201（新しい登録と同じ本文 status accepted。住所・ID・Set-Cookie なし、ADR-0080 の D4）
        CM-->>C1: 移り変わり（accepted）
        C1-->>V: 新しい登録と同じ「確認のメールを送った」の文を出す
    else 割り当てられる
        C2->>C2: パスワードを Argon2id でハッシュにする
        C2->>C3: 住所を割り当てる（候補かどうかは確かめない）
        C3->>C7: 1 つのトランザクションで、同じ住所・同じメールアドレスの期限切れの登録を消し（ADR-0087 の D5）、residents・credentials・addresses（active）・tenancies を作る<br/>同じトランザクションで auth_tokens（token_hash と暗号化したトークン mail_token_encrypted、ADR-0117 の D7）を作り、<br/>J18 mail.send（kind は email_verification と auth_token_id だけ）を jobs に積む（async.md §4 J18。トークンとメールアドレスは積まない、T-03）
        C2-->>CM: 201（本文 status accepted）
        CM-->>C1: 移り変わり（accepted）
    end
    C7--)C4: J18 mail.send（jobs、async.md §4 J18）
    opt kind が registration_attempt_notice（使用中のメールアドレス）
        C4->>C7: resident_id で residents・credentials を引く（退去を受け付けた・行がないなら送らない）
        C4-->>V: 持ち主のアドレスを復号し、リンクも要求の住所もない「すでに登録に使われている」知らせを送る（ADR-0117 の D8）
    end
    C4->>C7: email_verification のとき auth_tokens・credentials を引く（mail_token_encrypted がない・使った・登録から 24 時間を過ぎたなら送らない）
    C4-->>V: トークンとメールアドレスを復号し、確認のメールを送る（M1 はモックのメール、ADR-0033）
    C4->>C7: mail_token_encrypted・mail_token_key_version を NULL にする（J18 の手順 4）
    V->>C1: 確認のリンクを開く（トークンは URL のフラグメント）
    C1->>CM: フラグメントのトークンを渡す
    CM->>C2: POST /api/v1/email-verifications（token）
    C2->>C7: 1 つのトランザクションで auth_tokens.used_at と credentials.email_verified_at を書く（token_hash で引く、ADR-0117）
    C2-->>CM: 204（違う・切れた（登録から 24 時間）・使ったトークンは 400 token_invalid）
    V->>C1: ログインする
    CM-->>C1: 読み分けた結果
    C1->>CM: ログインの入力を渡す
    CM->>C2: POST /api/v1/sessions（email・password）
    C2->>C7: 流量の制限を数える（メールアドレスごとに 10 回／15 分・IP ごとに 50 回／15 分、ADR-0088）<br/>sessions の行を作る（token_hash・reauthenticated_at・expires_at、ADR-0117 の D1）
    C2-->>CM: 200 と Cookie（確認が済んでいなければパスワードの誤りと同じ 401）
    CM-->>C1: 読み分けた結果
    C1->>CM: loadMapScreen()
    CM->>C2: GET /api/v1/me（Cookie）
    C2->>C7: Cookie のトークンの token_hash で sessions を引く（invalidated_at なし・expires_at が今より後・退去を受け付けていない住民）
    alt セッションがない・切れた
        C2-->>CM: 401 unauthenticated
    else 通る
        C2->>C7: tenancies（is_current）と addresses から今の住所、residents からニックネーム・自己紹介を読む
        C2->>C3: 今の年齢を誕生日の回数で時計から計算する
        C2-->>CM: 200 住所・ニックネーム・自己紹介・age・birthday（ID なし、no-store）
    end
    CM->>C2: GET /api/v1/addresses/occupancy（/me と同時に 1 回）
    C2-->>CM: 200 住所と occupied だけ（件数なし）
    CM-->>C1: 地図の画面の状態（自分の住所・入居の一覧。me が読めなければ error、入居の一覧の失敗は層なし）
    C1-->>V: 地図の窓の中心に自分の家の印を出す
    opt ブラウザの外からトークンで使う（FR-130、ADR-0116 の D8〜D11）
        X->>C2: POST /api/v1/session-tokens（email・password。ログインと同じ）
        C2->>C7: ログインと同じ規則・同じ窓で合わせて数える<br/>sessions の行を作る（token_hash は値の SHA-256・reauthenticated_at）
        C2-->>X: 200 本文の token（no-store・Set-Cookie なし。値を返すのはこの応答だけ）
        X->>C2: GET /api/v1/me（Authorization: Bearer、Cookie なし）
        alt Cookie もある・形が違う・Origin が Host と同じ起点でない（D9）
            C2-->>X: 401 unauthenticated（DB を引かず、流量の制限に数えない）
        else 通る
            C2->>C7: token_hash で sessions を引き、住民ごとに数える（Cookie の要求と合わせて）
            C2-->>X: 200（Cookie と同じ本文）
        end
    end
```

## 読み方

- C1 は、画面の部品（React）と、UI から分けたクライアントのモジュール（`src/client/api/`）に分かれる（FR-129、ADR-0113 の D1、`m1-components.md`）。C2 を呼ぶのはモジュールだけで、画面の部品は `fetch` を直接呼ばない。登録の入力の検査（`validateRegistrationInput`）と、登録の結果から選択を外して候補と入居の一覧を取り直すかを決めること（`registrationTransitionOf`。409 だけが選択を外して取り直す）は、モジュールが持つ。TC-093 が確かめる。
- 確認が済まない登録が住所を押さえる期限と、確認のリンクの期限は、どちらも登録から 24 時間（ADR-0087、OQ-046 → 決定）。送り直しても延びない。期限を過ぎた登録は J14 が行ごと消す。
- web（C2）から worker（C4）への受け渡しは J18 `mail.send` の 1 つだけ（`async.md` §2 の J18 の行・§4 J18）。web はメールを送らず、worker はトークンを作らない。送り直し・再設定の依頼・メールアドレスの変更の要求と、変更の確認のあとの前のアドレスへの知らせ（`kind = email_change_notice`）も、同じ J18 で送る（`api.md` §7 F-02）。
- メールアドレスが使用中の登録は、新しい登録と同じ 201 と同じ本文で、住所を押さえず、知らせは持ち主のアドレスにだけ届く（図の opt の V は、そのアドレスの持ち主。要求した訪問者とは限らない）。確かめる順番は 429 → 400 → パスワードのハッシュ → 期限切れの登録の削除 → 住所の 409 → メールアドレス（`api.md` §7 F-02、ADR-0117 の D8）。
- 流量の制限の値と対象の経路は `security.md` §3.5 の表（ADR-0088）。
- 最後の opt は、ブラウザの外のクライアントがトークンで使う流れ（FR-130）。期限・取り消し・ログアウト・再認証は Cookie のセッションと同じで、トークンの要求のログアウトは `Set-Cookie` を返さない（ADR-0116 の D10）。TC-094・TC-095 が確かめる。
- 登録の画面が呼ぶ API は候補と入居の一覧の 2 つだけ。地図の画面は `me`・候補・入居の一覧と、M2 から住所録を呼ぶ（ADR-0084 の D4・D5）。
