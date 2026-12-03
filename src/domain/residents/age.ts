// 今の年齢の計算（YGO-113、FR-113・FR-127、ADR-0093 の D3、db.md §2、api.md §7 F-02）。
// 今の年齢 = age_at_registration +「age_base_date より後で、今日（JST）以前に来た誕生日の回数」。
// - 登録の日が誕生日でも、その日には上がらない（基準の日は数えない）。
// - JST の 0 時に上がる。今日は時計の値から jstDateOf で出す（時計は引数で受け取る、ADR-0112）。
// - 誕生日が 2/29 の住民は、うるう年でない年は 3/1 に上がる。
// - 上限の 999 を超えても、そのまま返す（CHECK は登録のときの値だけに掛かる）。
// - 列は書き換えず、読むときに計算する。呼ぶ側は age_base_date を `age_base_date::text` で読む
//   （node-pg は date の列を動かす機械の地方時の Date にするので、日付がずれうる）。
// 呼ぶのは本人のプロフィールの getMe（domain/residents/me.ts、GET /me、YGO-114）。
import { type Clock, jstDateOf } from '../../clock.js';

export interface AgeSource {
  /** 登録のときの年齢（residents.age_at_registration）。 */
  ageAtRegistration: number;
  /** 年齢を進める起点の日（residents.age_base_date、JST の `YYYY-MM-DD`）。 */
  ageBaseDate: string;
  birthdayMonth: number;
  birthdayDay: number;
}

const DATE_PATTERN = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** その年の誕生日の日付（`YYYY-MM-DD`）。2/29 はうるう年でない年は 3/1。 */
function birthdayIn(year: number, month: number, day: number): string {
  if (month === 2 && day === 29 && !isLeapYear(year)) return `${year}-03-01`;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/** 今の年齢。ageBaseDate の形が `YYYY-MM-DD` でなければ RangeError [assumed]。 */
export function currentAge(src: AgeSource, clock: Clock): number {
  const m = DATE_PATTERN.exec(src.ageBaseDate);
  if (m === null) throw new RangeError(`年齢の基準の日の形が正しくない: ${src.ageBaseDate}`);
  const baseYear = Number(m[1]);
  const today = jstDateOf(clock.now());
  const thisYear = Number(today.slice(0, 4));
  let count = 0;
  // ゼロ詰めの `YYYY-MM-DD` どうしは、文字列の比べで日付の前後になる。
  for (let year = baseYear; year <= thisYear; year++) {
    const b = birthdayIn(year, src.birthdayMonth, src.birthdayDay);
    if (src.ageBaseDate < b && b <= today) count++;
  }
  return src.ageAtRegistration + count;
}
