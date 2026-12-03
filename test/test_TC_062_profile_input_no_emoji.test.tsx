// TC-062（FR-124、YGO-136）: プロフィールの入力欄に絵文字を打っても貼っても値に残らず、顔文字と ★ は残る。
// 部品 src/client/profile/ProfileFields.tsx を jsdom で描き、Testing Library で打つ・貼る。値はどれも偽のもの。
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ProfileFields } from '../src/client/profile/ProfileFields.js';
import { containsEmoji, removeEmoji } from '../src/domain/text/emoji.js';

function nicknameBox() {
  return screen.getByLabelText('ニックネーム') as HTMLInputElement;
}
function bioBox() {
  return screen.getByLabelText('自己紹介') as HTMLTextAreaElement;
}

// 組み合わせの絵文字（家族の ZWJ 列・キーキャップ・肌の色・国旗・★ と U+FE0F）。
const COMPOUND: Array<[string, string]> = [
  ['家族の ZWJ 列', '\u{1F468}\u{200D}\u{1F469}\u{200D}\u{1F467}'],
  ['キーキャップの #', '#\u{FE0F}\u{20E3}'],
  ['肌の色つきの手', '\u{1F44D}\u{1F3FB}'],
  ['国旗', '\u{1F1EF}\u{1F1F5}'],
  ['★ と U+FE0F', '★\u{FE0F}'],
];

// 残す文字（顔文字と、U+FE0F のない ★ など）。user-event が鍵の記法に読む `{` と `[` は打たない。
const KEEP = '(^_^)(T_T)★♪♥☀☎✉©®™';

describe('TC-062 プロフィールの入力欄に絵文字を残さない', () => {
  it('TC-062 ニックネームに打った絵文字が値に残らない', async () => {
    const user = userEvent.setup();
    render(<ProfileFields />);
    await user.type(nicknameBox(), 'テスト住民\u{1F600}');
    expect(nicknameBox().value).toBe('テスト住民');
  });

  it('TC-062 自己紹介に貼った絵文字が値に残らず、顔文字と ★ は残る', async () => {
    const user = userEvent.setup();
    render(<ProfileFields />);
    await user.click(bioBox());
    await user.paste('こんにちは\u{1F600}(^_^)★');
    expect(bioBox().value).toBe('こんにちは(^_^)★');
  });

  it.each(COMPOUND)('TC-062 貼った組み合わせの絵文字（%s）は切れ端を残さず丸ごと消える', async (_name, emoji) => {
    const user = userEvent.setup();
    render(<ProfileFields />);
    await user.click(nicknameBox());
    await user.paste(`前${emoji}後`);
    const v = nicknameBox().value;
    expect(v).toBe('前後');
    expect(containsEmoji(v)).toBe(false);
    expect(v).not.toMatch(/[\u{200D}\u{FE0F}\u{20E3}]/u);
  });

  it('TC-062 顔文字と U+FE0F のない ★ などは、打っても貼っても残る', async () => {
    const user = userEvent.setup();
    render(<ProfileFields />);
    await user.type(nicknameBox(), KEEP);
    expect(nicknameBox().value).toBe(KEEP);
    await user.click(bioBox());
    await user.paste(KEEP);
    expect(bioBox().value).toBe(KEEP);
  });

  it('TC-062 IME の変換の途中は値をそのまま持ち、変換が終わると絵文字を取り除く', () => {
    render(<ProfileFields />);
    const box = nicknameBox();
    fireEvent.compositionStart(box);
    fireEvent.change(box, { target: { value: 'わらい\u{1F600}' } });
    expect(box.value).toBe('わらい\u{1F600}');
    fireEvent.compositionEnd(box);
    expect(box.value).toBe('わらい');
  });

  it('TC-062 onChange に渡す値には絵文字がない', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ProfileFields onChange={onChange} />);
    await user.type(nicknameBox(), 'テスト\u{1F600}');
    await user.click(bioBox());
    await user.paste('よろしく\u{1F44D}\u{1F3FB}(^_^)');
    expect(onChange).toHaveBeenCalled();
    for (const [values] of onChange.mock.calls) {
      expect(containsEmoji(values.nickname)).toBe(false);
      expect(containsEmoji(values.bio)).toBe(false);
    }
    expect(onChange.mock.calls.at(-1)?.[0]).toEqual({ nickname: 'テスト', bio: 'よろしく(^_^)' });
  });

  it('TC-062 初めの値の絵文字も取り除く', () => {
    render(<ProfileFields initialNickname={'テスト住民\u{1F600}'} initialBio={'夕方\u{1F1EF}\u{1F1F5}★'} />);
    expect(nicknameBox().value).toBe('テスト住民');
    expect(bioBox().value).toBe('夕方★');
  });

  it('TC-062 removeEmoji は絵文字だけを取り除き、ほかの文字はそのまま返す', () => {
    expect(removeEmoji('')).toBe('');
    expect(removeEmoji('\u{2000B}テスト')).toBe('\u{2000B}テスト');
    expect(removeEmoji(KEEP)).toBe(KEEP);
    expect(removeEmoji('a\u{1F600}b\u{231A}c')).toBe('abc');
  });
});
