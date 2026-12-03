// 絵文字の判定（FR-124、YGO-111、api.md §7 F-04「本文の絵文字」・ADR-0069 の D13・ADR-0070 の D2）。
// 次のどれかの文字を含めば絵文字とする [assumed]:
// - Emoji_Presentation の性質を持つ文字（既定で絵文字として出る文字）
// - U+FE0F（異体字セレクタ 16。前の文字を絵文字として出す）・U+20E3（キーキャップの囲み）
// - Emoji_Modifier（肌の色）・Regional_Indicator（国旗の部品）
// 顔文字と、U+FE0F のない ★・♪・♥・☀・☎・✉・©・®・™ は通す。そのため `\p{Emoji}` は使わない
// （U+FE0F なしの ♥ や ©、数字や `#` まで絵文字に数えるため）。依存は足さず、正規表現 1 つで書く [assumed]。
// `g` フラグは付けない（lastIndex が残り、続けて呼んだ結果が変わるため）。

const EMOJI_RE = /[\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}\u{FE0F}\u{20E3}]/u;

/** 文字列に絵文字が 1 つでもあれば true。 */
export function containsEmoji(text: string): boolean {
  return EMOJI_RE.test(text);
}
