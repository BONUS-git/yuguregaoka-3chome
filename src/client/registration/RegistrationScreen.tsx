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
// - 見た目は確かめたモック（.ai/design/mock/c-chanoma-newspaper/register.html、YGO-177、TC-102）に合わせる: 題字の板 → 題 →
//   住所の節（地図・凡例・候補の一覧）→ あなたのことの節（メールアドレス・パスワード・年齢・誕生日と注意書き・変えられない注記・
//   確かめのチェック）→「登録する」（主の操作はこれ 1 つ）→ 409 と送れなかったときの文。送ったあとは題字の下に文だけを出す。
//   CSS は ../paper.css（紙と木の共通の形）と ./registration.css で、どちらも画面の根 .paper-screen の下だけに効く。
//   モックと違える箇所と理由は .ai/design/notes.md §5「実装との食い違い」。
// - 入力の検査・送る本文・要求・結果の読み分けと状態の移り変わりは UI から分けたモジュール（src/client/api/ の register・
//   canSendRegistration・registrationTransitionOf、FR-129）が決める。この部品は fetch を直接呼ばない。
import { useId, useState } from 'react';
import type { FormEvent } from 'react';
import { API_PATHS, canSendRegistration, clientApi, registrationTransitionOf } from '../api/index.js';
import type { RegistrationInput } from '../api/index.js';
import { RegistrationAddressPicker } from './RegistrationAddressPicker.js';
import '../paper.css';
import './registration.css';

/** 登録の経路（api.md §7 F-02）。正本は src/client/api/paths.ts。 */
export const REGISTRATIONS_PATH = API_PATHS.registrations;

/** 画面の文（確かめたモックと同じ。YGO-177）。 */
export const MASTHEAD_TEXT = '夕暮ヶ丘三丁目';
export const REGISTER_TITLE_TEXT = '住所を選んで登録する';
export const ADDRESS_SECTION_HEADING = '住所';
export const ADDRESS_SECTION_HINT = '地図の候補の印か空き家の印を押すか、下の候補から選びます。';
export const YOU_SECTION_HEADING = 'あなたのこと';
export const SUBMIT_LABEL = '登録する';

/** 決まった文。 */
export const REGISTRATION_CONFLICT_TEXT = 'この住所は選べませんでした。ほかの住所を選んでください';
export const BIRTHDAY_NOTICE_TEXT = 'この町での誕生日です（本当の日でなくてかまいません）';
export const IMMUTABLE_NOTICE_TEXT = '年齢と誕生日はあとから変えられません';
export const IMMUTABLE_CONFIRM_LABEL = '年齢と誕生日があとから変えられないことを確かめました'; // [assumed]
export const REGISTRATION_ACCEPTED_TEXT = '確認のメールを送りました。メールの案内に沿って登録を済ませてください'; // [assumed]
export const REGISTRATION_ERROR_TEXT = '登録できませんでした。入力を確かめて、時間をおいてからもう一度送ってください'; // [assumed]

const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
const DAYS = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'));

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

  const input: RegistrationInput = { address: selected, email, password, age, month, day, confirmed };
  const canSend = canSendRegistration(input, outcome === 'sending');

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSend) return;
    setOutcome('sending');
    const t = registrationTransitionOf(await clientApi.register(input));
    if (t.clearSelection) setSelected(null);
    if (t.reload) setReloadKey((k) => k + 1);
    setOutcome(t.outcome);
  }

  return (
    <div className="paper-screen" data-paper-screen="">
      <header className="masthead">
        <div className="nameplate">
          <p className="brand" data-masthead="">
            {MASTHEAD_TEXT}
          </p>
        </div>
      </header>
      <main className="main">
        {outcome === 'accepted' ? (
          <p role="status" className="status" data-registration-status="accepted">
            {REGISTRATION_ACCEPTED_TEXT}
          </p>
        ) : (
          <>
            <h1 className="page-title">{REGISTER_TITLE_TEXT}</h1>
            <form data-registration-screen="" noValidate onSubmit={(e) => void onSubmit(e)}>
              <section className="panel" data-register-section="address">
                <h2>{ADDRESS_SECTION_HEADING}</h2>
                <p className="hint">{ADDRESS_SECTION_HINT}</p>
                <RegistrationAddressPicker selected={selected} onSelect={setSelected} reloadKey={reloadKey} />
              </section>
              <section className="panel" data-register-section="you">
                <h2>{YOU_SECTION_HEADING}</h2>
                <label className="field">
                  <span>メールアドレス</span>
                  <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
                </label>
                <label className="field">
                  <span>パスワード</span>
                  <input
                    type="password"
                    name="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </label>
                <label className="field">
                  <span>年齢</span>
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
                <fieldset className="birthday" data-birthday="">
                  <legend>誕生日</legend>
                  <label className="field inline">
                    <span>月</span>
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
                  <label className="field inline">
                    <span>日</span>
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
                  <p id={noticeId} className="hint" data-birthday-notice="">
                    {BIRTHDAY_NOTICE_TEXT}
                  </p>
                </fieldset>
                <p id={immutableId} className="notice" data-immutable-notice="">
                  {IMMUTABLE_NOTICE_TEXT}
                </p>
                <label className="choice">
                  <input
                    type="checkbox"
                    name="immutable-confirm"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  <span>{IMMUTABLE_CONFIRM_LABEL}</span>
                </label>
                <p className="primary-row">
                  <button type="submit" className="button primary" disabled={!canSend}>
                    {SUBMIT_LABEL}
                  </button>
                </p>
                {outcome === 'conflict' && (
                  <p role="alert" className="status alert" data-registration-status="conflict">
                    {REGISTRATION_CONFLICT_TEXT}
                  </p>
                )}
                {outcome === 'error' && (
                  <p role="alert" className="status alert" data-registration-status="error">
                    {REGISTRATION_ERROR_TEXT}
                  </p>
                )}
              </section>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
