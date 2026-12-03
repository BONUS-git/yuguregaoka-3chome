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

// 入力欄で絵文字を残さないための取り除き（FR-124 の TC-062、YGO-136）。判定は上の containsEmoji だけを使い、
// 別の判定を書かない。文字列を見える 1 文字（書記素のまとまり）に分け、絵文字を含むまとまりを丸ごと落とす [assumed]。
// まとまりごとに落とすので、家族の ZWJ 列・キーキャップ・肌の色・国旗・`★` と U+FE0F のような組み合わせが、
// U+200D・U+FE0F・`#` などの切れ端を残さずに消える。Intl.Segmenter は Node と現行のブラウザーにあり、依存は足さない。
const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** 絵文字を含む見える 1 文字を取り除いた文字列を返す。絵文字のない部分（顔文字・★ など）はそのまま。 */
export function removeEmoji(text: string): string {
  if (!containsEmoji(text)) return text;
  let out = '';
  for (const { segment } of GRAPHEMES.segment(text)) {
    if (!containsEmoji(segment)) out += segment;
  }
  return out;
}
