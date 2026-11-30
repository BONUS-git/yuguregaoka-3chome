-- YGO-103: .ai/db.md §2「住民・住所」の addresses・tenancies の 2 表（FR-003、TC-005）。
-- scripts/check.sh が psql --single-transaction で当てるので、BEGIN・COMMIT は書かない。
-- 主キーの既定 gen_random_uuid() は UUID v4（db.md §1 の 2、ADR-0082）。db.md に既定の記述がないため [assumed]。

CREATE TABLE addresses (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 既定は [assumed]
    address_text text NOT NULL UNIQUE,              -- NOT NULL は [assumed]（UNIQUE は db.md §2）
    status text NOT NULL,                           -- NOT NULL は [assumed]。値の CHECK は置かない [assumed]
    forwarding_expires_at timestamptz,
    dormancy_notified_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),  -- NOT NULL と既定は [assumed]
    vacated_at timestamptz
);

CREATE TABLE tenancies (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 既定は [assumed]
    -- db.md §2 は FK→residents NULL。residents はまだないため、外部キーは YGO-077 が ALTER TABLE で足す [assumed]。
    resident_id uuid NULL,
    address_id uuid NOT NULL REFERENCES addresses (id),  -- NOT NULL は [assumed]
    started_at timestamptz NOT NULL,                     -- NOT NULL は [assumed]
    ended_at timestamptz NULL,
    is_current boolean NOT NULL,                         -- NOT NULL は [assumed]
    resident_erased_at timestamptz NULL
);

-- 現在の居住は 1 住所に 1 行（db.md §2 の UNIQUE(address_id) where is_current）。
CREATE UNIQUE INDEX tenancies_address_id_current_key ON tenancies (address_id) WHERE is_current;
