-- YGO-077: .ai/db.md §2「住民・住所」の residents・credentials・sessions・auth_tokens・staff_roles・rate_limit_buckets の
-- 6 表と、tenancies.resident_id から residents への外部キー（ADR-0102・ADR-0080・ADR-0090・ADR-0093、TC-068）。
-- scripts/check.sh が psql --single-transaction で当てるので、BEGIN・COMMIT は書かない。
-- 主キーの既定 gen_random_uuid() は UUID v4（db.md §1 の 2、ADR-0082）。db.md に既定の記述がないため [assumed]。
-- 外部キーは ON DELETE を書かない既定（NO ACTION、ADR-0091 の D9）。
-- 時刻の列は 6 表とも DB の既定（now()）を置かない [assumed]。書く側が時計のアダプタ（YGO-080）の時刻を渡す。
-- DB の側で時刻を比べるところの扱いは YGO-092 が決める。

CREATE TABLE residents (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 既定は [assumed]
    nickname text NULL,                             -- NULL 可は [assumed]（任意の表示名、FR-009）
    bio text NULL,                                  -- NULL 可は [assumed]
    age_at_registration smallint NOT NULL,
    age_base_date date NOT NULL,
    birthday_month smallint NOT NULL,
    birthday_day smallint NOT NULL,
    last_login_at timestamptz NULL,                 -- NULL 可は [assumed]（まだログインしていない）
    created_at timestamptz NOT NULL,                -- NOT NULL は [assumed]。既定は置かない [assumed]（時計のアダプタの時刻を書く）
    deleted_at timestamptz NULL,
    CONSTRAINT residents_age_at_registration_check CHECK (age_at_registration BETWEEN 0 AND 999),
    CONSTRAINT residents_birthday_month_check CHECK (birthday_month BETWEEN 1 AND 12),
    CONSTRAINT residents_birthday_day_check CHECK (birthday_day BETWEEN 1 AND 31),
    -- 2/29 は許し、2/30・4/31 などは許さない（db.md §2、ADR-0093 の D5）。
    CONSTRAINT residents_birthday_month_day_check CHECK (
        birthday_day <= CASE
            WHEN birthday_month = 2 THEN 29
            WHEN birthday_month IN (4, 6, 9, 11) THEN 30
            ELSE 31
        END
    )
);
-- 誕生日で引く索引は置かない（db.md §2。組 1・2 と誕生日の欄を作るときに足す）。

CREATE TABLE credentials (
    resident_id uuid PRIMARY KEY REFERENCES residents (id),
    email_encrypted bytea NOT NULL,                 -- NOT NULL は [assumed]（住民 1 人に 1 つのメールアドレス）
    email_key_version int NOT NULL,
    email_hmac bytea NOT NULL,
    email_hmac_key_version int NOT NULL,
    password_hash text NOT NULL,
    email_verified_at timestamptz NULL,
    totp_secret_encrypted bytea NULL,
    totp_key_version int NULL,
    totp_enabled_at timestamptz NULL,
    totp_last_step bigint NULL,
    created_at timestamptz NOT NULL,                -- NOT NULL は [assumed]。既定は置かない [assumed]（時計のアダプタの時刻を書く。未確認の登録の 24 時間の起点）
    updated_at timestamptz NOT NULL,                -- NOT NULL は [assumed]。既定は置かない [assumed]（時計のアダプタの時刻を書く）
    CONSTRAINT credentials_email_hmac_key UNIQUE (email_hmac_key_version, email_hmac),
    CONSTRAINT credentials_totp_pair_check CHECK (
        (totp_secret_encrypted IS NULL) = (totp_key_version IS NULL)
    ),
    CONSTRAINT credentials_totp_enabled_check CHECK (
        totp_enabled_at IS NULL OR totp_secret_encrypted IS NOT NULL
    )
);
CREATE INDEX credentials_email_key_version_idx ON credentials (email_key_version);
CREATE INDEX credentials_email_hmac_key_version_idx ON credentials (email_hmac_key_version);
CREATE INDEX credentials_totp_key_version_idx ON credentials (totp_key_version)
    WHERE totp_key_version IS NOT NULL;

CREATE TABLE sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 既定は [assumed]
    token_hash bytea NOT NULL UNIQUE,
    resident_id uuid NOT NULL REFERENCES residents (id),
    created_at timestamptz NOT NULL,                -- 既定は置かない [assumed]（時計のアダプタの時刻を書く）
    last_seen_at timestamptz NOT NULL,              -- 既定は置かない [assumed]
    expires_at timestamptz NOT NULL,
    reauthenticated_at timestamptz NOT NULL,        -- 既定は置かない [assumed]
    second_factor_at timestamptz NULL,
    invalidated_at timestamptz NULL
);
-- IP アドレスと端末の情報の列は置かない（ADR-0090 の D3）。
CREATE INDEX sessions_resident_id_idx ON sessions (resident_id);
CREATE INDEX sessions_expires_at_idx ON sessions (expires_at);

CREATE TABLE auth_tokens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 既定は [assumed]
    token_hash bytea NOT NULL UNIQUE,
    resident_id uuid NOT NULL REFERENCES residents (id),
    purpose text NOT NULL,
    new_email_encrypted bytea NULL,
    new_email_key_version int NULL,
    created_at timestamptz NOT NULL,                -- 既定は置かない [assumed]（時計のアダプタの時刻を書く）
    expires_at timestamptz NOT NULL,
    used_at timestamptz NULL,
    mail_token_encrypted bytea NULL,
    mail_token_key_version int NULL,
    old_email_encrypted bytea NULL,
    old_email_key_version int NULL,
    CONSTRAINT auth_tokens_purpose_check CHECK (
        purpose IN ('email_verification', 'password_reset', 'email_change')
    ),
    -- email_change のときだけ 2 列とも値があり、それ以外は 2 列とも NULL。
    CONSTRAINT auth_tokens_new_email_check CHECK (
        (purpose = 'email_change' AND new_email_encrypted IS NOT NULL AND new_email_key_version IS NOT NULL)
        OR (purpose <> 'email_change' AND new_email_encrypted IS NULL AND new_email_key_version IS NULL)
    ),
    CONSTRAINT auth_tokens_mail_token_pair_check CHECK (
        (mail_token_encrypted IS NULL) = (mail_token_key_version IS NULL)
    ),
    CONSTRAINT auth_tokens_old_email_pair_check CHECK (
        (old_email_encrypted IS NULL) = (old_email_key_version IS NULL)
    ),
    CONSTRAINT auth_tokens_old_email_check CHECK (
        old_email_encrypted IS NULL OR (purpose = 'email_change' AND used_at IS NOT NULL)
    )
);
CREATE INDEX auth_tokens_resident_id_idx ON auth_tokens (resident_id);
CREATE INDEX auth_tokens_expires_at_idx ON auth_tokens (expires_at);

CREATE TABLE staff_roles (
    resident_id uuid NOT NULL REFERENCES residents (id),  -- NOT NULL は主キーの列から
    role text NOT NULL,
    granted_at timestamptz NOT NULL,                      -- 既定は置かない [assumed]（運用者の CLI が書く）
    granted_by text NOT NULL,
    PRIMARY KEY (resident_id, role),
    CONSTRAINT staff_roles_role_check CHECK (role IN ('moderator'))
);

CREATE TABLE rate_limit_buckets (
    key bytea NOT NULL,                             -- NOT NULL は主キーの列から
    window_start timestamptz NOT NULL,              -- NOT NULL は主キーの列から
    count int NOT NULL,                             -- 既定は置かない [assumed]（数えの INSERT が 1 を書く）
    updated_at timestamptz NOT NULL,                -- 既定は置かない [assumed]
    PRIMARY KEY (key, window_start)
);
-- 住民を指す外部キーを持たない（db.md §2）。

-- tenancies.resident_id は FK→residents NULL（db.md §2）。YGO-103 の時点では residents がなかったので、ここで足す [assumed]。
ALTER TABLE tenancies
    ADD CONSTRAINT tenancies_resident_id_fkey FOREIGN KEY (resident_id) REFERENCES residents (id);
