import { describe, expect, test } from 'vitest';
import { containsEmoji } from '../src/domain/text/emoji.js';

// TC-060（FR-124）: 絵文字の判定（YGO-111、api.md §7 F-04「本文の絵文字」）。
// Emoji_Presentation・U+FE0F・U+20E3・Emoji_Modifier・Regional_Indicator のどれかを含めば絵文字。
// 顔文字と、U+FE0F のない ★・♪・♥・☀・☎・✉・©・®・™ は通す。DB を使わない単体のテスト。

const EMOJI: Array<[string, string]> = [
  ['笑顔', '\u{1F600}'],
  ['文の中の笑顔', 'こんにちは\u{1F600}よろしく'],
  ['末尾の笑顔', 'よろしく\u{1F600}'],
  ['★ と U+FE0F', '★\u{FE0F}'],
  ['♥ と U+FE0F', '♥\u{FE0F}'],
  ['キーキャップの #', '#\u{FE0F}\u{20E3}'],
  ['U+FE0F のないキーキャップの *', '*\u{20E3}'],
  ['肌の色つきの手', '\u{1F44D}\u{1F3FB}'],
  ['単独の肌の色', '\u{1F3FB}'],
  ['国旗', '\u{1F1EF}\u{1F1F5}'],
  ['単独の Regional_Indicator', '\u{1F1E6}'],
  ['腕時計（BMP の Emoji_Presentation）', '\u{231A}'],
];

const NOT_EMOJI: Array<[string, string]> = [
  ['顔文字 1', '(^_^)'],
  ['顔文字 2', '(´・ω・`)'],
  ['顔文字 3', '＼(^o^)／'],
  ['★', '★'],
  ['♪', '♪'],
  ['♥', '♥'],
  ['☀', '☀'],
  ['☎', '☎'],
  ['✉', '✉'],
  ['©', '©'],
  ['®', '®'],
  ['™', '™'],
  ['漢字とかな', '夕暮ヶ丘の住民です'],
  ['英字', 'Hello'],
  ['#', '#'],
  ['*', '*'],
  ['サロゲートの対の漢字', '\u{2000B}'],
  ['空文字', ''],
];

describe('TC-060 絵文字の判定', () => {
  test.each(EMOJI)('TC-060 絵文字とする: %s', (_name, text) => {
    expect(containsEmoji(text)).toBe(true);
  });

  test.each(NOT_EMOJI)('TC-060 絵文字としない: %s', (_name, text) => {
    expect(containsEmoji(text)).toBe(false);
  });

  test('TC-060 同じ値を続けて呼んでも結果が変わらない', () => {
    for (const [, text] of [...EMOJI, ...NOT_EMOJI]) {
      const first = containsEmoji(text);
      expect(containsEmoji(text)).toBe(first);
      expect(containsEmoji(text)).toBe(first);
    }
  });
});
