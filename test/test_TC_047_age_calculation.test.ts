import { describe, expect, test } from 'vitest';
import { FakeClock } from '../src/clock.js';
import { type AgeSource, currentAge } from '../src/domain/residents/age.js';

// TC-047（FR-113、単体）: 今の年齢の計算（ADR-0093 の D3、db.md §2）。DB を使わず、偽の時計で動かす（ADR-0112）。
// 今の年齢 = 登録のときの年齢 +「基準の日より後で、今日（JST）以前に来た誕生日の回数」。

function src(ageBaseDate: string, birthday: [number, number], ageAtRegistration = 30): AgeSource {
  return { ageAtRegistration, ageBaseDate, birthdayMonth: birthday[0], birthdayDay: birthday[1] };
}

function ageAt(s: AgeSource, instant: string): number {
  return currentAge(s, new FakeClock(instant));
}

describe('TC-047 年齢の計算', () => {
  test('TC-047 登録の日が誕生日でも、その日には上がらない', () => {
    const s = src('2026-12-01', [12, 1]);
    expect(ageAt(s, '2026-12-01T09:00:00+09:00')).toBe(30);
    expect(ageAt(s, '2026-12-01T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-11-30T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-12-01T00:00:00+09:00')).toBe(31);
  });

  test('TC-047 JST の 0 時に上がる（前の日の 23:59:59.999 と 0:00、UTC の 15:00Z の境目）', () => {
    const s = src('2026-12-01', [4, 1]);
    expect(ageAt(s, '2027-03-31T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-04-01T00:00:00+09:00')).toBe(31);
    // 同じ境目を UTC で: 3/31 14:59:59.999Z は JST の 3/31、15:00Z は JST の 4/1。
    expect(ageAt(s, '2027-03-31T14:59:59.999Z')).toBe(30);
    expect(ageAt(s, '2027-03-31T15:00:00Z')).toBe(31);
    // UTC の日付が 4/1 でも、JST ではすでに上がっている（4/1 の 0 時からずっと 31）。
    expect(ageAt(s, '2027-04-01T00:00:00Z')).toBe(31);
  });

  test('TC-047 2/29 の誕生日は、うるう年でない年は 2/28 には上がらず 3/1 に上がる', () => {
    const s = src('2026-12-01', [2, 29]);
    expect(ageAt(s, '2027-02-28T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-03-01T00:00:00+09:00')).toBe(31);
  });

  test('TC-047 2/29 の誕生日は、うるう年には 2/29 に上がり、3/1 に二重には数えない', () => {
    const s = src('2026-12-01', [2, 29]);
    expect(ageAt(s, '2028-02-28T23:59:59.999+09:00')).toBe(31);
    expect(ageAt(s, '2028-02-29T00:00:00+09:00')).toBe(32);
    expect(ageAt(s, '2028-03-01T00:00:00+09:00')).toBe(32);
    expect(ageAt(s, '2029-02-28T23:59:59.999+09:00')).toBe(32);
    expect(ageAt(s, '2029-03-01T00:00:00+09:00')).toBe(33);
  });

  test('TC-047 何年か過ぎれば、その回数だけ上がる（うるう年でない年をまたぐ）', () => {
    const s = src('2026-12-01', [4, 1]);
    // 2027〜2035 の 9 回の 4/1 が過ぎ、2036 の 4/1 はまだ。
    expect(ageAt(s, '2036-03-31T23:59:59.999+09:00')).toBe(39);
    expect(ageAt(s, '2036-04-01T00:00:00+09:00')).toBe(40);
    // 2/29 の誕生日: 2027〜2036 の 10 回（うるう年は 2/29、そうでない年は 3/1）。
    const leap = src('2026-12-01', [2, 29]);
    expect(ageAt(leap, '2036-02-28T23:59:59.999+09:00')).toBe(39);
    expect(ageAt(leap, '2036-02-29T00:00:00+09:00')).toBe(40);
    expect(ageAt(leap, '2037-03-01T00:00:00+09:00')).toBe(41);
  });

  test('TC-047 12-31 に登録した 12-31 生まれは、その日は上がらず、次の年の 12-31 に上がる', () => {
    const s = src('2026-12-31', [12, 31]);
    expect(ageAt(s, '2026-12-31T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-01-01T00:00:00+09:00')).toBe(30);
    expect(ageAt(s, '2027-12-30T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2027-12-31T00:00:00+09:00')).toBe(31);
  });

  test('TC-047 基準の日のあとで同じ年に来た誕生日は、その年のうちに上がる', () => {
    const s = src('2026-12-01', [12, 25]);
    expect(ageAt(s, '2026-12-24T23:59:59.999+09:00')).toBe(30);
    expect(ageAt(s, '2026-12-25T00:00:00+09:00')).toBe(31);
  });

  test('TC-047 999 で登録した住民は、1 年たつと 1000 を返す（上限で止めない）', () => {
    const s = src('2026-12-01', [4, 1], 999);
    expect(ageAt(s, '2027-03-31T23:59:59.999+09:00')).toBe(999);
    expect(ageAt(s, '2027-04-01T00:00:00+09:00')).toBe(1000);
  });

  test('TC-047 時計を引数で受け取り、進めると結果が変わる', () => {
    const clock = new FakeClock('2027-03-31T23:59:59+09:00');
    const s = src('2026-12-01', [4, 1]);
    expect(currentAge(s, clock)).toBe(30);
    clock.advance(1000);
    expect(currentAge(s, clock)).toBe(31);
  });

  test('TC-047 基準の日の形が YYYY-MM-DD でなければ RangeError', () => {
    const clock = new FakeClock('2027-04-01T00:00:00+09:00');
    for (const bad of ['2026-12-1', '2026/12/01', '', '2026-12-01T00:00:00Z']) {
      expect(() => currentAge(src(bad, [4, 1]), clock)).toThrow(RangeError);
    }
  });
});
