// 本人のプロフィール（GET・PATCH /api/v1/me、YGO-098・YGO-110・YGO-114、api.md §7 F-02、FR-001・FR-008・FR-009・FR-113・FR-127）。
// - 今の居住記録（tenancies.is_current）の住所と、ニックネーム・自己紹介（GET /me では年齢と誕生日の 4 列も）だけを読む。
//   ID の列は SELECT しない（api.md §5）。
// - age・birthday（FR-113・FR-127、ADR-0093 の D2〜D4、YGO-114）: GET /me（getMe）だけが返す。今の年齢は読むときに
//   age.ts の currentAge で計算し、誕生日は `MM-DD` にする。PATCH /me の 200（updateMe）は MeProfile だけで、
//   年齢も誕生日も返さない。年齢と誕生日の 4 列を書き換える文はここにも、どこにも置かない（ADR-0093 の D2）。
// - 今の居住記録がなければ undefined（経路は 401 にする [assumed]）。
// - PATCH の本文の検査（parseMePatch。形の 400 のあとに絵文字の 400、FR-124・YGO-111）と更新（updateMe）。
//   `reject` の段の 422（FR-126）はその FR の M のチケットが足す。
import type pg from 'pg';
import type { Clock } from '../../clock.js';
import { containsEmoji } from '../text/emoji.js';
import { currentAge } from './age.js';

/** 本人のプロフィールのうち、PATCH /me の 200 が返す項目（年齢と誕生日を持たない）。 */
export interface MeProfile {
  address: string;
  nickname: string | null;
  bio: string | null;
}

/** GET /me の本文。今の年齢と誕生日（`MM-DD`）を足したもの（ADR-0093 の D4）。 */
export interface Me extends MeProfile {
  age: number;
  birthday: string;
}

/** ニックネームの長さの上限（コードポイントの数）[assumed]。 */
export const NICKNAME_MAX_LENGTH = 30;
/** 自己紹介の長さの上限（コードポイントの数）[assumed]。 */
export const BIO_MAX_LENGTH = 400;

/** PATCH /me の本文の中身。省いた項目は変えない。null は未設定に戻す。 */
export interface MePatch {
  nickname?: string | null;
  bio?: string | null;
}

const PATCH_KEYS: ReadonlySet<string> = new Set(['nickname', 'bio']);

// 制御文字（Unicode の Cc）。自己紹介だけは改行 \n を許す [assumed]。
const CONTROL_RE = /\p{Cc}/u;
const CONTROL_EXCEPT_LF_RE = /[^\P{Cc}\n]/u;

/** 1 つの項目の値を確かめる。null は通す。形が違えば false。 */
function validText(value: unknown, maxLength: number, allowNewline: boolean): value is string | null {
  if (value === null) return true;
  if (typeof value !== 'string') return false;
  // 対になっていないサロゲートは保存できないので断る [assumed]。
  if (!value.isWellFormed()) return false;
  if (value.trim() === '') return false;
  if ((allowNewline ? CONTROL_EXCEPT_LF_RE : CONTROL_RE).test(value)) return false;
  return [...value].length <= maxLength;
}

/**
 * PATCH /me の本文を確かめる（YGO-110）。形が違えば undefined（400 `validation_failed`）。
 * - オブジェクトで、キーは `nickname`・`bio` だけ。少なくとも 1 つ要る。知らないキー（`age`・`birthday` を含む）は断る [assumed]。
 * - 各値は null か、1〜上限のコードポイントの文字列。空文字・空白だけ・制御文字は断る（自己紹介は改行を許す）[assumed]。
 * - すべての項目の形を確かめたあと、どれかの値に絵文字があれば要求ごと断る（FR-124、domain/text/emoji.ts、YGO-111）。
 *   ほかの項目も変えない。
 */
export function parseMePatch(body: unknown): MePatch | undefined {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) return undefined;
  const keys = Object.keys(body);
  if (keys.length === 0 || keys.some((k) => !PATCH_KEYS.has(k))) return undefined;
  const b = body as Record<string, unknown>;
  const out: MePatch = {};
  if (Object.hasOwn(b, 'nickname')) {
    if (!validText(b.nickname, NICKNAME_MAX_LENGTH, false)) return undefined;
    out.nickname = b.nickname;
  }
  if (Object.hasOwn(b, 'bio')) {
    if (!validText(b.bio, BIO_MAX_LENGTH, true)) return undefined;
    out.bio = b.bio;
  }
  for (const v of [out.nickname, out.bio]) {
    if (typeof v === 'string' && containsEmoji(v)) return undefined;
  }
  return out;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * GET /me の本文（YGO-114）。今の年齢は時計（ADR-0112）で計算する。age_base_date は `::text` で読む
 * （node-pg が date を機械の地方時の Date にして日付がずれないように、age.ts）。
 */
export async function getMe(db: pg.Pool, residentId: string, clock: Clock): Promise<Me | undefined> {
  const r = await db.query<{
    address: string;
    nickname: string | null;
    bio: string | null;
    age_at_registration: number;
    age_base_date: string;
    birthday_month: number;
    birthday_day: number;
  }>(
    `SELECT a.address_text AS address, r.nickname, r.bio,
            r.age_at_registration, r.age_base_date::text AS age_base_date, r.birthday_month, r.birthday_day
       FROM residents r
       JOIN tenancies t ON t.resident_id = r.id AND t.is_current
       JOIN addresses a ON a.id = t.address_id
      WHERE r.id = $1 AND r.deleted_at IS NULL`,
    [residentId],
  );
  const row = r.rows[0];
  if (!row) return undefined;
  const age = currentAge(
    {
      ageAtRegistration: row.age_at_registration,
      ageBaseDate: row.age_base_date,
      birthdayMonth: row.birthday_month,
      birthdayDay: row.birthday_day,
    },
    clock,
  );
  return {
    address: row.address,
    nickname: row.nickname,
    bio: row.bio,
    age,
    birthday: `${pad2(row.birthday_month)}-${pad2(row.birthday_day)}`,
  };
}

async function getMeProfile(db: pg.Pool, residentId: string): Promise<MeProfile | undefined> {
  const r = await db.query<MeProfile>(
    `SELECT a.address_text AS address, r.nickname, r.bio
       FROM residents r
       JOIN tenancies t ON t.resident_id = r.id AND t.is_current
       JOIN addresses a ON a.id = t.address_id
      WHERE r.id = $1 AND r.deleted_at IS NULL`,
    [residentId],
  );
  const row = r.rows[0];
  return row ? { address: row.address, nickname: row.nickname, bio: row.bio } : undefined;
}

/**
 * ニックネームと自己紹介を 1 文で更新し、更新後の MeProfile（`{address, nickname, bio}`）を返す。省いた項目は変えない。
 * 年齢と誕生日は返さない（誕生日を返すのは GET /me だけ、ADR-0093 の D4）。
 * 退去を受け付けた住民・今の居住記録がない住民は undefined（経路は 401 にする [assumed]）。
 */
export async function updateMe(db: pg.Pool, residentId: string, patch: MePatch): Promise<MeProfile | undefined> {
  const r = await db.query(
    `UPDATE residents
        SET nickname = CASE WHEN $2::boolean THEN $3::text ELSE nickname END,
            bio = CASE WHEN $4::boolean THEN $5::text ELSE bio END
      WHERE id = $1 AND deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM tenancies t WHERE t.resident_id = residents.id AND t.is_current)`,
    [
      residentId,
      Object.hasOwn(patch, 'nickname'),
      patch.nickname ?? null,
      Object.hasOwn(patch, 'bio'),
      patch.bio ?? null,
    ],
  );
  if (r.rowCount === 0) return undefined;
  return getMeProfile(db, residentId);
}
