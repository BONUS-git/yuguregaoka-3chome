// TC-054（FR-114、YGO-135）: 登録が 409 なら決まった文を出し、選択を外し、候補と入居の一覧を 1 回ずつ取り直す（ADR-0084 の D7）。
// 対照として 400・429・通信の失敗では選択を残して取り直さず、201 では確認のメールの文を出す（ADR-0080 の D4）。
// 画面 src/client/registration/RegistrationScreen.tsx を jsdom で描き、fetch を差し替える。値はどれも偽の値。
import userEvent from '@testing-library/user-event';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  REGISTRATION_ACCEPTED_TEXT,
  REGISTRATION_CONFLICT_TEXT,
  REGISTRATION_ERROR_TEXT,
} from '../src/client/registration/RegistrationScreen.js';
import {
  CANDIDATES,
  CAND_A,
  CAND_B,
  FAKE_EMAIL,
  FAKE_PASSWORD,
  MARKER,
  OCCUPANCY,
  REGISTRATIONS,
  VACANT_1,
  candidateMark,
  checkedRadios,
  count,
  fillRegistrationForm,
  installCountingFetch,
  json,
  radioOf,
  renderRegistrationScreen,
  restoreFetch,
  selectedAddressText,
  selectedMarkAddresses,
  settle,
  submitButton,
  vacantOption,
  waitForMap,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

// 取り直しの 2 回目に返す候補（偽の値。1 回目にない住所を含む）。
const CAND_NEW = '夕暮ヶ丘三丁目 7-2';

function candidatesByCall(n: number): Response {
  const list = n === 1 ? [CAND_A, CAND_B] : [CAND_B, CAND_NEW];
  return json(200, { candidates: list.map((address) => ({ address })) });
}

function statusText(container: HTMLElement, kind: string): string | null {
  return container.querySelector(`[data-registration-status="${kind}"]`)?.textContent ?? null;
}

function listAddresses(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).map((i) => i.value);
}

describe('TC-054 登録が 409 なら決まった文を出し、選択を外し、候補と入居の一覧を取り直す', () => {
  it('TC-054 候補を選んで 409: 決まった文・選択が外れる・candidates と occupancy を 1 回ずつ取り直す', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({
      [CANDIDATES]: candidatesByCall,
      [REGISTRATIONS]: () => json(409, { error: 'conflict' }),
    });
    const { container } = await renderRegistrationScreen();
    expect(listAddresses(container)).toEqual([CAND_A, CAND_B]);
    await user.click(candidateMark(container, CAND_A));
    await fillRegistrationForm(user, container);
    expect(submitButton(container).disabled).toBe(false);
    await user.click(submitButton(container));

    await waitFor(() => expect(statusText(container, 'conflict')).toBe(REGISTRATION_CONFLICT_TEXT));
    await waitForMap(container);
    await waitFor(() => expect(listAddresses(container)).toEqual([CAND_B, CAND_NEW]));
    // 選択が一覧・印・「選んだ住所」のどれからも外れる。
    expect(checkedRadios(container)).toEqual([]);
    expect(selectedMarkAddresses(container)).toEqual([]);
    expect(selectedAddressText(container)).toBeNull();
    // 住所を選び直すまで送れない。
    expect(submitButton(container).disabled).toBe(true);
    await settle();
    expect(count(calls, CANDIDATES)).toBe(2);
    expect(count(calls, OCCUPANCY)).toBe(2);
    expect(count(calls, REGISTRATIONS)).toBe(1);
    // 取り直した候補を選んで送れる。
    await user.click(radioOf(container, CAND_NEW));
    expect(submitButton(container).disabled).toBe(false);
  });

  it('TC-054 候補でない空き家を選んで 409 でも、選択が外れて取り直す', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({ [REGISTRATIONS]: () => json(409, { error: 'conflict' }) });
    const { container } = await renderRegistrationScreen();
    await user.click(vacantOption(container, VACANT_1));
    expect(selectedAddressText(container)).toBe(`選んだ住所: ${VACANT_1}`);
    await fillRegistrationForm(user, container);
    await user.click(submitButton(container));

    await waitFor(() => expect(statusText(container, 'conflict')).toBe(REGISTRATION_CONFLICT_TEXT));
    await waitForMap(container);
    await settle();
    expect(selectedAddressText(container)).toBeNull();
    expect(selectedMarkAddresses(container)).toEqual([]);
    expect(checkedRadios(container)).toEqual([]);
    expect(count(calls, CANDIDATES)).toBe(2);
    expect(count(calls, OCCUPANCY)).toBe(2);
    const sent = calls.find((c) => c.url === REGISTRATIONS)!;
    expect((JSON.parse(sent.body!) as { address: string }).address).toBe(VACANT_1);
  });

  it('TC-054 409 の文は本文によらず同じで、住所や応答の余分な項目を出さない', async () => {
    const user = userEvent.setup();
    installCountingFetch({
      [REGISTRATIONS]: () => json(409, { error: 'conflict', reason: MARKER, address: MARKER, count: 7 }),
    });
    const { container } = await renderRegistrationScreen();
    await user.click(radioOf(container, CAND_A));
    await fillRegistrationForm(user, container);
    await user.click(submitButton(container));
    await waitFor(() => expect(statusText(container, 'conflict')).toBe(REGISTRATION_CONFLICT_TEXT));
    await waitForMap(container);
    await settle();
    expect(container.textContent).not.toContain(MARKER);
    expect(statusText(container, 'conflict')).not.toContain(CAND_A);
    expect(statusText(container, 'conflict')).not.toMatch(/[0-9]/);
  });

  it('TC-054 対照: 400・429・通信の失敗では決まった文を出し、選択を残し、取り直さない', async () => {
    const outcomes: Array<[string, () => Response]> = [
      ['400', () => json(400, { error: 'validation_failed' })],
      ['429', () => json(429, { error: 'rate_limited' })],
      [
        '通信の失敗',
        () => {
          throw new TypeError('偽の通信の失敗');
        },
      ],
    ];
    for (const [label, make] of outcomes) {
      const user = userEvent.setup();
      const calls = installCountingFetch({ [REGISTRATIONS]: make });
      const r = await renderRegistrationScreen();
      await user.click(radioOf(r.container, CAND_A));
      await fillRegistrationForm(user, r.container);
      await user.click(submitButton(r.container));
      await waitFor(() => expect(statusText(r.container, 'error'), label).toBe(REGISTRATION_ERROR_TEXT));
      await settle();
      expect(statusText(r.container, 'conflict'), label).toBeNull();
      expect(checkedRadios(r.container), label).toEqual([CAND_A]);
      expect(count(calls, CANDIDATES), label).toBe(1);
      expect(count(calls, OCCUPANCY), label).toBe(1);
      // 自動では送り直さない。
      expect(count(calls, REGISTRATIONS), label).toBe(1);
      r.unmount();
      restoreFetch();
    }
  });

  it('TC-054 対照: 201 なら確認のメールの文を出し、取り直さない', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
    const { container } = await renderRegistrationScreen();
    await user.click(radioOf(container, CAND_B));
    await fillRegistrationForm(user, container);
    await user.click(submitButton(container));
    await waitFor(() => expect(statusText(container, 'accepted')).toBe(REGISTRATION_ACCEPTED_TEXT));
    await settle();
    expect(count(calls, CANDIDATES)).toBe(1);
    expect(count(calls, OCCUPANCY)).toBe(1);
    expect(count(calls, REGISTRATIONS)).toBe(1);
  });

  it('TC-054 送る要求は POST で、本文は address・email・password・age（数値）・birthday（MM-DD）', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({ [REGISTRATIONS]: () => json(409, { error: 'conflict' }) });
    const { container } = await renderRegistrationScreen();
    await user.click(radioOf(container, CAND_A));
    await fillRegistrationForm(user, container, { age: '7', month: '02', day: '09' });
    await user.click(submitButton(container));
    await waitFor(() => expect(count(calls, REGISTRATIONS)).toBe(1));
    const sent = calls.find((c) => c.url === REGISTRATIONS)!;
    expect(sent.method).toBe('POST');
    expect(JSON.parse(sent.body!)).toEqual({
      address: CAND_A,
      email: FAKE_EMAIL,
      password: FAKE_PASSWORD,
      age: 7,
      birthday: '02-09',
    });
    await waitForMap(container);
    await settle();
  });
});
