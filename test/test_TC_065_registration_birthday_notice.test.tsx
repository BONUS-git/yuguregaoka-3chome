// TC-065（FR-127、YGO-135）: 登録の画面に誕生日の注意書き（「この町での誕生日です（本当の日でなくてかまいません）」）と、
// 送る前に「年齢と誕生日はあとから変えられません」が出て、確かめるまで送れない（ADR-0093 の D5、図 m1-registration-sequence）。
// 画面 src/client/registration/RegistrationScreen.tsx を jsdom で描き、fetch を差し替える。値はどれも偽の値。
import userEvent from '@testing-library/user-event';
import { fireEvent } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BIRTHDAY_NOTICE_TEXT,
  IMMUTABLE_NOTICE_TEXT,
} from '../src/client/registration/RegistrationScreen.js';
import {
  CAND_A,
  REGISTRATIONS,
  count,
  fillRegistrationForm,
  installCountingFetch,
  json,
  radioOf,
  renderRegistrationScreen,
  restoreFetch,
  settle,
  submitButton,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

function describedBy(el: Element): string[] {
  return (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter((s) => s.length > 0);
}

describe('TC-065 登録の画面の誕生日の注意書きと「年齢と誕生日はあとから変えられません」', () => {
  it('TC-065 誕生日の注意書きが出て、誕生日の入力と aria-describedby で結ばれている', async () => {
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    const notice = container.querySelector('[data-birthday-notice]')!;
    expect(notice.textContent).toBe(BIRTHDAY_NOTICE_TEXT);
    expect(notice.id).not.toBe('');
    for (const name of ['birthday-month', 'birthday-day']) {
      const input = container.querySelector(`select[name="${name}"]`)!;
      expect(describedBy(input), name).toContain(notice.id);
    }
    // 注意書きは誕生日の入力のそば（同じ fieldset の中）。
    expect(notice.closest('[data-birthday]')).toBe(container.querySelector('[data-birthday]'));
    // 月は 01〜12、日は 01〜31 を選べる。
    const months = Array.from(container.querySelectorAll('select[name="birthday-month"] option')).map(
      (o) => (o as HTMLOptionElement).value,
    );
    expect(months.slice(1)).toEqual(Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0')));
    expect(container.querySelectorAll('select[name="birthday-day"] option')).toHaveLength(32);
  });

  it('TC-065 「年齢と誕生日はあとから変えられません」が送るボタンの前に出て、年齢と誕生日の入力と結ばれている', async () => {
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    const immutable = container.querySelector('[data-immutable-notice]')!;
    expect(immutable.textContent).toBe(IMMUTABLE_NOTICE_TEXT);
    const button = submitButton(container);
    expect(immutable.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const sel of ['input[name="age"]', 'select[name="birthday-month"]', 'select[name="birthday-day"]']) {
      expect(describedBy(container.querySelector(sel)!), sel).toContain(immutable.id);
    }
  });

  it('TC-065 確かめのチェックボックスに入れるまで送れず、押しても登録の要求が来ない。入れると送れる', async () => {
    const user = userEvent.setup();
    const calls = installCountingFetch({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
    const { container } = await renderRegistrationScreen();
    await user.click(radioOf(container, CAND_A));
    await fillRegistrationForm(user, container, { confirm: false });
    expect(submitButton(container).disabled).toBe(true);
    await user.click(submitButton(container));
    fireEvent.submit(container.querySelector('form')!);
    await settle();
    expect(count(calls, REGISTRATIONS)).toBe(0);

    await user.click(container.querySelector<HTMLInputElement>('input[name="immutable-confirm"]')!);
    expect(submitButton(container).disabled).toBe(false);
    await user.click(submitButton(container));
    await settle();
    expect(count(calls, REGISTRATIONS)).toBe(1);
  });

  it('TC-065 年齢か誕生日（月・日）が空なら送れない', async () => {
    const cases: Array<[string, { age?: string; month?: string; day?: string }]> = [
      ['年齢が空', { age: '' }],
      ['月が空', { month: '' }],
      ['日が空', { day: '' }],
    ];
    for (const [label, opts] of cases) {
      const user = userEvent.setup();
      const calls = installCountingFetch({ [REGISTRATIONS]: () => json(201, { status: 'accepted' }) });
      const r = await renderRegistrationScreen();
      await user.click(radioOf(r.container, CAND_A));
      await fillRegistrationForm(user, r.container, opts);
      expect(submitButton(r.container).disabled, label).toBe(true);
      fireEvent.submit(r.container.querySelector('form')!);
      await settle();
      expect(count(calls, REGISTRATIONS), label).toBe(0);
      r.unmount();
      restoreFetch();
    }
  });
});
