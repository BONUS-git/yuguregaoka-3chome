# M1 のコンポーネント図（F-01・F-02・F-19）

M1 で動くコンポーネントと、そのあいだの呼び出し。ID は `architecture.md` §2 の C1〜C13 と同じ。M1 で使わない C4 のジョブ・C5〜C13 の大半は描かない（全体の図は `architecture.md` §3）。

- FR: FR-001, FR-002, FR-003, FR-007, FR-010, FR-091, FR-092, FR-098, FR-100, FR-103, FR-113, FR-114, FR-115, FR-124, FR-127, FR-129, FR-130, FR-131
- ADR: 0010, 0033, 0061, 0062, 0070, 0080, 0082, 0083, 0084, 0087, 0088, 0093, 0100, 0113, 0115, 0116, 0117
- 確かめた M: M1

```mermaid
flowchart TB
    subgraph Browser["ブラウザ"]
        C1["C1 Web クライアントの画面の部品（React SPA）<br/>登録の画面・ログイン・プロフィール<br/>地図: 共有の白黒の SVG（img）<br/>＋ 印の層（自分の家・候補・空き家）<br/>＋ 入居の層・配置の定義と関数"]
        C1api["C1 クライアントのモジュール（src/client/api/）<br/>React と DOM に依らない（FR-129）<br/>要求の組み立て・入力の検査・<br/>応答とエラーの読み分け・画面の状態の移り変わり<br/>契約の版と接頭辞 /api/v1（FR-131）"]
        C1 -->|"関数を呼ぶ（fetch を直接呼ばない）"| C1api
    end

    subgraph Web["web プロセス"]
        C2["C2 API（Fastify）<br/>認証なし: 候補・入居の一覧・登録・ログイン・<br/>トークンの発行・メールの確認・送り直し・再設定<br/>認証あり（Cookie か Authorization: Bearer）: me・<br/>セッション・再認証・パスワードとメールアドレスの変更<br/>絵文字は 400・流量の制限は 429"]
        C3w["C3 居住者と住所のサブモジュール<br/>住所のプールの静的な定義<br/>入居の読み方・割り当て（409）<br/>今の年齢の計算（時計）"]
        C5r["C3 モデレーションのサブモジュール<br/>絵文字の検査（全ての入力で同じ関数）"]
        C9["C9 KeyProvider<br/>メールアドレスと TOTP の秘密の暗号化の鍵<br/>メールアドレスと流量の制限の HMAC の鍵<br/>（ローカルは偽の鍵）"]
    end

    subgraph Worker["worker プロセス"]
        C4["C4 worker<br/>J18 mail.send: 確認と再設定のメール・<br/>メールアドレスの変更の知らせ・<br/>使用中のメールアドレスでの登録の知らせ<br/>（メールのアダプタ MAIL_ADAPTER）<br/>J14: 確認が済まない 24 時間を過ぎた登録と<br/>1 日たった数えの行と期限切れのトークンを消す"]
        Mail["モックのメール / ローカルの SMTP<br/>（宛先はループバックだけ）"]
    end

    C7[("C7 PostgreSQL<br/>residents・credentials・sessions・staff_roles<br/>auth_tokens<br/>rate_limit_buckets・addresses・tenancies・jobs")]

    C1api -->|"HTTPS / JSON<br/>GET addresses/candidates・occupancy・me<br/>POST registrations・sessions など"| C2
    C2 --> C3w
    C2 --> C5r
    C2 --> C9
    C3w --> C7
    C2 -->|"credentials・sessions・rate_limit_buckets"| C7
    C4 -->|"J14 の削除・J18 が送った値の列を NULL にする"| C7
    C2 -. "J18 mail.send を同じトランザクションで積む" .-> C7
    C7 -. "jobs（J18 mail.send）" .-> C4
    C4 --> Mail
```

## 読み方

- C1 の中は、画面の部品（React）と、UI から独立したクライアントのモジュール（`src/client/api/`）に分かれる（FR-129、ADR-0113 の D1）。C2 を呼ぶのはモジュールだけで、画面の部品は `fetch` を直接呼ばない。モジュールは React と DOM に依らないので、MVP の後の WebView のアプリ（ADR-0115）からも同じモジュールを使える。TC-093 が確かめる。モジュールは `api.md` の冒頭の契約の版と同じ版の値（`src/client/api/contract.ts`）を持ち、C2 に送る要求のメソッド・パス・本文の項目は `api.md` §7 の行に沿う（FR-131、`api.md` §3）。TC-096 が確かめる。
- C2 の認証の要る経路は、`__Host-session` Cookie か `Authorization: Bearer <トークン>` で認証する（FR-130、ADR-0116 の D1・D9）。トークンは `POST /api/v1/session-tokens` が本文で返し（D8）、Cookie と同じ `sessions` の行に結び付く。Cookie とトークンが両方ある要求と、`Origin` が要求の `Host` と同じ起点でないトークンの要求は、DB を引かずに 401 で断る。ブラウザの外のクライアント（MVP の後の WebView のアプリ、ADR-0115）がトークンを使う。TC-094・TC-095 が確かめる。
- 地図の画像・配置の定義は C1 の静的なファイルで、地図のための API は入居の一覧だけ。DB の地図の表と、座標を返す経路はない（ADR-0083 の D3）。
- 地図の土台の SVG（`src/client/map/town-base.svg`）は、web が `/api/v1/` の外の `GET /map/town-base.svg` で配る（認証なし・流量の制限の外。api.md §7 F-19）。
- C2 は登録の住所が候補かどうかを確かめない。プールにない住所は 400、C3 が割り当てられない住所は 409（ADR-0082 の D3）。
- 点線の経路（web が確認と再設定のメールを worker に渡す）は J18 `mail.send`（`async.md` §2 の J18 の行・§4 J18）。web が登録・送り直し・再設定の依頼・メールアドレスの変更の要求と確認と同じトランザクションで `jobs` に積み、ペイロードは `{kind, auth_token_id}` だけ（使用中のメールアドレスでの登録の知らせ `registration_attempt_notice` は `{kind, resident_id}` だけ、ADR-0117 の D8）（`security.md` T-03）。トークンと前のアドレスは `auth_tokens` の列に `EMAIL_KEYRING` で暗号化して置き、worker が復号して送る（ADR-0117 の D7。`RESET_TOKEN_SIGNING_KEY` は web だけ、`environment.md` §8.1）。
