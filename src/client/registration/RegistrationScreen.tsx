// 登録の画面の全体（FR-114 の TC-054・FR-127 の TC-065、ADR-0084 の D7・ADR-0093 の D5・ADR-0080 の D4、YGO-135）。
// 住所の選択（RegistrationAddressPicker.tsx）に選択の状態と取り直しの合図（reloadKey）を渡し、認証情報・年齢・誕生日を入れて
// `POST /api/v1/registrations`（api.md §7 F-02）を 1 回押して 1 回だけ送る。自動では送り直さない。
// - 誕生日は月と日の select を `MM-DD` にまとめる。そばに「この町での誕生日です（本当の日でなくてかまいません）」を出し、
//   aria-describedby で入力と結ぶ。暦にない月日（02-30 など）はサーバーの 400 に任せる [assumed]。
// - 送るボタンの前に「年齢と誕生日はあとから変えられません」を出し、確かめのチェックボックスに入れるまで送れない [assumed]
//   （図 m1-registration-sequence の「示して確かめる」）。住所を選んでいない・入力が空・送っている途中も送れない。
// - 409: 決まった文を出し、選択を外し、candidates と occupancy を 1 回ずつ取り直す（D7。前に使われた住所か、同時の登録で
//   負けたかを分けない）。201: 確認のメールの文（使用中のメールアドレスでも同じ、ADR-0080 の D4）。400・429・ほか・通信の失敗:
//   決まった文で、選択は残し、取り直さない。どの文にも数・住所・理由を入れず、応答の本文は読まない。
import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { RegistrationAddressPicker } from './RegistrationAddressPicker.js';

/** 登録の経路（api.md §7 F-02）。 */
export const REGISTRATIONS_PATH = '/api/v1/registrations';

/** 決まった文。 */
export const REGISTRATION_CONFLICT_TEXT = 'この住所は選べませんでした。ほかの住所を選んでください';
export const BIRTHDAY_NOTICE_TEXT = 'この町での誕生日です（本当の日でなくてかまいません）';
export const IMMUTABLE_NOTICE_TEXT = '年齢と誕生日はあとから変えられません';
export const IMMUTABLE_CONFIRM_LABEL = '年齢と誕生日があとから変えられないことを確かめました'; // [assumed]
export const REGISTRATION_ACCEPTED_TEXT = '確認のメールを送りました。メールの案内に沿って登録を済ませてください'; // [assumed]
export const REGISTRATION_ERROR_TEXT = '登録できませんでした。入力を確かめて、時間をおいてからもう一度送ってください'; // [assumed]

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));

/** 年齢の入力を 0〜999 の整数に読む。読めなければ null。 */
export function readAge(value: string): number | null {
  if (!/^[0-9]{1,3}$/.test(value)) return null;
  return Number(value);
}

type Outcome = 'idle' | 'sending' | 'accepted' | 'conflict' | 'error';

export function RegistrationScreen() {
  const [selected, setSelected] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [age, setAge] = useState('');
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>('idle');
  const id = useId();
  const noticeId = `${id}-birthday-notice`;
  const immutableId = `${id}-immutable-notice`;

  const ageValue = readAge(age);
  const canSend =
    outcome !== 'sending' &&
    selected !== null &&
    email.length > 0 &&
    password.length > 0 &&
    ageValue !== null &&
    month !== '' &&
    day !== '' &&
    confirmed;

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSend || selected === null || ageValue === null) return;
    setOutcome('sending');
    let status: number | null;
    try {
      const res = await fetch(REGISTRATIONS_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ address: selected, email, password, age: ageValue, birthday: `${month}-${day}` }),
      });
      status = res.status;
    } catch {
      status = null;
    }
    if (status === 201) {
      setOutcome('accepted');
    } else if (status === 409) {
      setSelected(null);
      setReloadKey((k) => k + 1);
      setOutcome('conflict');
    } else {
      setOutcome('error');
    }
  }

  if (outcome === 'accepted') {
    return (
      <p role="status" data-registration-status="accepted">
        {REGISTRATION_ACCEPTED_TEXT}
      </p>
    );
  }

  return (
    <form data-registration-screen="" noValidate onSubmit={(e) => void onSubmit(e)}>
      <RegistrationAddressPicker selected={selected} onSelect={setSelected} reloadKey={reloadKey} />
      {outcome === 'conflict' && (
        <p role="alert" data-registration-status="conflict">
          {REGISTRATION_CONFLICT_TEXT}
        </p>
      )}
      <label>
        メールアドレス
        <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>
      <label>
        パスワード
        <input
          type="password"
          name="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </label>
      <label>
        年齢
        <input
          type="number"
          name="age"
          min={0}
          max={999}
          step={1}
          value={age}
          onChange={(e) => setAge(e.target.value)}
          aria-describedby={immutableId}
          required
        />
      </label>
      <fieldset data-birthday="">
        <legend>誕生日</legend>
        <label>
          月
          <select
            name="birthday-month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-describedby={`${noticeId} ${immutableId}`}
            required
          >
            <option value="">--</option>
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label>
          日
          <select
            name="birthday-day"
            value={day}
            onChange={(e) => setDay(e.target.value)}
            aria-describedby={`${noticeId} ${immutableId}`}
            required
          >
            <option value="">--</option>
            {DAYS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <p id={noticeId} data-birthday-notice="">
          {BIRTHDAY_NOTICE_TEXT}
        </p>
      </fieldset>
      <p id={immutableId} data-immutable-notice="">
        {IMMUTABLE_NOTICE_TEXT}
      </p>
      <label>
        <input
          type="checkbox"
          name="immutable-confirm"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        {IMMUTABLE_CONFIRM_LABEL}
      </label>
      {outcome === 'error' && (
        <p role="alert" data-registration-status="error">
          {REGISTRATION_ERROR_TEXT}
        </p>
      )}
      <button type="submit" disabled={!canSend}>
        登録する
      </button>
    </form>
  );
}
