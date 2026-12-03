// 本人のプロフィール（GET・PATCH /api/v1/me、YGO-098・YGO-110、api.md §7 F-02、FR-001・FR-008・FR-009）。
// - 今の居住記録（tenancies.is_current）の住所と、ニックネーム・自己紹介だけを読む。ID の列は SELECT しない（api.md §5）。
// - age・birthday（FR-113・FR-127、ADR-0093）: 今の年齢の計算は age.ts（YGO-113）、GET /me で返すのは YGO-114。
// - 今の居住記録がなければ undefined（経路は 401 にする [assumed]）。
// - PATCH の本文の検査（parseMePatch。形の 400 のあとに絵文字の 400、FR-124・YGO-111）と更新（updateMe）。
//   `reject` の段の 422（FR-126）はその FR の M のチケットが足す。
import type pg from 'pg';
import { containsEmoji } from '../text/emoji.js';

export interface Me {
  address: string;
  nickname: string | null;
  bio: string | null;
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

export async function getMe(db: pg.Pool, residentId: string): Promise<Me | undefined> {
  const r = await db.query<Me>(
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
 * ニックネームと自己紹介を 1 文で更新し、更新後のプロフィールを返す。省いた項目は変えない。
 * 退去を受け付けた住民・今の居住記録がない住民は undefined（経路は 401 にする [assumed]）。
 */
export async function updateMe(db: pg.Pool, residentId: string, patch: MePatch): Promise<Me | undefined> {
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
  return getMe(db, residentId);
}
