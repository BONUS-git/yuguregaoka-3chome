// プロフィールの入力欄（FR-008・FR-009 の項目、FR-124 の TC-062、YGO-136）。
// 打った・貼った絵文字を値に残さない。判定と取り除きは src/domain/text/emoji.ts のもの（YGO-111 の containsEmoji を
// 使う removeEmoji）だけを使い、クライアントに別の判定を作らない。顔文字と U+FE0F のない ★ などは残る。
// - IME の変換の途中は打ったままの値を持ち、変換が終わったとき（compositionend）に取り除く [assumed]
//   （変換の途中で値を書き換えると日本語の入力が壊れるため）。
// - 初めの値からも取り除く。onChange に渡す値には絵文字がない。
// - 取り除いたあと、カーソルが末尾に動くことがある [assumed]（値を書き換える制御の入力欄の振る舞い）。
// 文字数の上限・送信・画面は、このチケットの範囲の外。
// 見た目は登録の画面と同じ届出用紙の記入枠（../paper.css の .field。項目名の札と朱の罫の入力欄、自己紹介は便箋）にそろえる
// （YGO-177）。登録で送る中身にニックネームと自己紹介はないので、登録の画面には置かない（.ai/design/notes.md §5）。
// 紙の形が効くのは、この部品を画面の根 .paper-screen の下に置いたときだけ。
import { useId, useRef, useState } from 'react';
import type { ChangeEvent, CompositionEvent } from 'react';
import { removeEmoji } from '../../domain/text/emoji.js';
import '../paper.css';

export type ProfileValues = { nickname: string; bio: string };

type FieldElement = HTMLInputElement | HTMLTextAreaElement;

function useEmojiFreeField(initial: string, onValue: (value: string) => void) {
  const [value, setValue] = useState(() => removeEmoji(initial));
  const composing = useRef(false);

  function commit(raw: string) {
    const cleaned = removeEmoji(raw);
    setValue(cleaned);
    onValue(cleaned);
  }

  return {
    value,
    onChange(e: ChangeEvent<FieldElement>) {
      if (composing.current) {
        setValue(e.currentTarget.value);
        return;
      }
      commit(e.currentTarget.value);
    },
    onCompositionStart() {
      composing.current = true;
    },
    onCompositionEnd(e: CompositionEvent<FieldElement>) {
      composing.current = false;
      commit(e.currentTarget.value);
    },
  };
}

export function ProfileFields({
  initialNickname = '',
  initialBio = '',
  onChange,
}: {
  initialNickname?: string;
  initialBio?: string;
  onChange?: (values: ProfileValues) => void;
}) {
  const id = useId();
  const current = useRef<ProfileValues>({
    nickname: removeEmoji(initialNickname),
    bio: removeEmoji(initialBio),
  });

  function update(patch: Partial<ProfileValues>) {
    current.current = { ...current.current, ...patch };
    onChange?.(current.current);
  }

  const nickname = useEmojiFreeField(initialNickname, (v) => update({ nickname: v }));
  const bio = useEmojiFreeField(initialBio, (v) => update({ bio: v }));

  return (
    <div className="profile-fields">
      <div className="field">
        <label htmlFor={`${id}-nickname`}>ニックネーム</label>
        <input id={`${id}-nickname`} type="text" {...nickname} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-bio`}>自己紹介</label>
        <textarea id={`${id}-bio`} {...bio} />
      </div>
    </div>
  );
}
