// TC-102（FR-114・FR-128、G-115、YGO-177）: 登録の画面の見た目を確かめたモック（.ai/design/mock/c-chanoma-newspaper/register.html）
// に合わせたこと。(1) 構成の順と主の操作 (2) CSS の配色・文字・押せるところの高さ (3) 外の読み込みと 360px を超える固定の幅がない
// (4) 決まった文が変わらない。jsdom は CSS の描画を計算しないので、(2)・(3) の CSS は src/client/paper.css と
// src/client/registration/registration.css のファイルの宣言を読んで確かめる。値はどれも偽の値（environment.md §4.2）。
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { MARK_STYLE, SELECTED_CANDIDATE_STYLE } from '../src/client/map/TownMap.js';
import { ProfileFields } from '../src/client/profile/ProfileFields.js';
import {
  CANDIDATES_ERROR_TEXT,
  CANDIDATE_LIST_LEGEND,
  MAP_LEGEND_ITEMS,
  PICKER_LOADING_TEXT,
  SELECTED_ADDRESS_PREFIX,
} from '../src/client/registration/RegistrationAddressPicker.js';
import {
  ADDRESS_SECTION_HEADING,
  ADDRESS_SECTION_HINT,
  BIRTHDAY_NOTICE_TEXT,
  IMMUTABLE_CONFIRM_LABEL,
  IMMUTABLE_NOTICE_TEXT,
  MASTHEAD_TEXT,
  REGISTER_TITLE_TEXT,
  REGISTRATION_ACCEPTED_TEXT,
  REGISTRATION_CONFLICT_TEXT,
  REGISTRATION_ERROR_TEXT,
  SUBMIT_LABEL,
  YOU_SECTION_HEADING,
} from '../src/client/registration/RegistrationScreen.js';
import {
  CANDIDATES,
  CAND_A,
  REGISTRATIONS,
  VACANT_1,
  candidateMark,
  fillRegistrationForm,
  installCountingFetch,
  json,
  radioOf,
  renderRegistrationScreen,
  restoreFetch,
  submitButton,
  vacantOption,
} from './registration-picker-fixture.js';

afterEach(() => {
  restoreFetch();
});

const PHONE_WIDTH = 360;
const CSS_FILES = ['src/client/paper.css', 'src/client/registration/registration.css'];
const MOCK_HTML = '.ai/design/mock/c-chanoma-newspaper/register.html';

function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

// --- CSS を規則に分ける ---

interface Rule {
  readonly file: string;
  readonly selectors: string[];
  readonly decls: Map<string, string>;
}

function stripCssComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** いちばん内側の規則（@media の中を含む）を「選択子 { 宣言 }」に分ける。 */
function parseRules(file: string, text: string): Rule[] {
  const body = stripCssComments(text).replace(/@charset[^;]*;/g, '');
  const out: Rule[] = [];
  for (const m of body.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1]!
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '');
    const decls = new Map<string, string>();
    for (const d of m[2]!.split(';')) {
      const i = d.indexOf(':');
      if (i < 0) continue;
      decls.set(d.slice(0, i).trim().toLowerCase(), d.slice(i + 1).trim());
    }
    out.push({ file, selectors, decls });
  }
  return out;
}

const CSS_TEXT = CSS_FILES.map((f) => ({ file: f, text: read(f) }));
const RULES = CSS_TEXT.flatMap(({ file, text }) => parseRules(file, text));

/** その選択子を持つ規則のうち、その性質を宣言した最後の規則の値（同じ選択子が複数の規則にあるため）。 */
function declOf(selector: string, prop: string): string | undefined {
  const rs = RULES.filter((x) => x.selectors.includes(selector) && x.decls.has(prop));
  return rs.at(-1)?.decls.get(prop);
}

/** 長さを px にする（rem・em は 16px として数える）。 */
function toPx(n: string, unit: string): number {
  return unit === 'px' ? Number(n) : Number(n) * 16;
}

/** 宣言の値にある長さ（px・rem・em）をすべて px にして返す。 */
function lengthsOf(value: string): number[] {
  return [...value.matchAll(/(-?[0-9.]+)(px|rem|em)\b/g)].map(([, n, u]) => toPx(n!, u!));
}

/** 14px より小さい font-size の宣言の説明（なければ空）。 */
function smallFonts(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  for (const r of rules) {
    const v = r.decls.get('font-size');
    if (v === undefined) continue;
    for (const px of lengthsOf(v)) if (px < 14) out.push(`${r.selectors.join(', ')} font-size: ${v}`);
  }
  return out;
}

/** 360px を超える固定の幅（px の width・min-width）の宣言の説明（なければ空）。 */
function overWideDecls(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  for (const r of rules) {
    for (const prop of ['width', 'min-width']) {
      const v = r.decls.get(prop);
      if (v === undefined) continue;
      for (const [, n] of v.matchAll(/(-?[0-9.]+)px\b/g)) {
        if (Number(n) > PHONE_WIDTH) out.push(`${r.selectors.join(', ')} ${prop}: ${v}`);
      }
    }
  }
  return out;
}

/** 外の読み込み（http(s)://・@import・@font-face・data: でない url(）の説明（なければ空）。 */
function externalLoads(text: string): string[] {
  const body = stripCssComments(text);
  const out: string[] = [];
  const http = body.match(/https?:\/\//i);
  if (http) out.push(`URL: ${http[0]}`);
  if (/@import\b/i.test(body)) out.push('@import');
  if (/@font-face\b/i.test(body)) out.push('@font-face');
  // data: の SVG は丸ごと除き（中の url(%23…) は SVG の中の参照）、残りの url( を外の読み込みと数える。
  const rest = body.replace(/url\(\s*"data:[^"]*"\s*\)/g, '');
  if (/url\(/i.test(rest)) out.push('data: でない url(');
  return out;
}

/** 画面の根 .paper-screen の下に限らない選択子（なければ空）。 */
function unscopedSelectors(rules: readonly Rule[]): string[] {
  return rules
    .flatMap((r) => r.selectors)
    .filter((s) => !(s === '.paper-screen' || s.startsWith('.paper-screen ') || s === 'body:has(.paper-screen)'));
}

/** DOM で 360px を超える固定の幅（style の px の width・min-width と width の属性）を持つ要素（TC-092 と同じ当て方）。 */
function overWideElements(container: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of Array.from(container.querySelectorAll<HTMLElement | SVGElement>('*'))) {
    const style = (el as HTMLElement).style;
    for (const prop of ['width', 'min-width'] as const) {
      const m = /^(-?[0-9.]+)px$/.exec(style.getPropertyValue(prop).trim());
      if (m !== null && Number(m[1]) > PHONE_WIDTH) out.push(`${el.tagName} style ${prop}`);
    }
    const attr = el.getAttribute('width');
    if (attr !== null && Number(attr) > PHONE_WIDTH) {
      const w = style.getPropertyValue('width');
      if (w === '' || /px$/.test(w.trim())) out.push(`${el.tagName} width 属性=${attr}`);
    }
  }
  return out;
}

function before(a: Element, b: Element): boolean {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

function one(container: HTMLElement, selector: string): Element {
  const all = container.querySelectorAll(selector);
  if (all.length !== 1) throw new Error(`${selector} が 1 つでない（${all.length} 個）`);
  return all[0]!;
}

async function submitWith(status: number) {
  const user = userEvent.setup();
  installCountingFetch({ [REGISTRATIONS]: () => json(status, status === 201 ? { status: 'accepted' } : { error: 'x' }) });
  const r = await renderRegistrationScreen();
  await user.click(candidateMark(r.container, CAND_A));
  await fillRegistrationForm(user, r.container);
  await user.click(submitButton(r.container));
  return r;
}

describe('TC-102 (1) 登録の画面の構成の順と主の操作', () => {
  it('TC-102 題字 → 題 → 住所（地図・凡例・候補の一覧）→ あなたのこと（メールアドレス・パスワード・年齢・誕生日・注記・確かめ）→「登録する」', async () => {
    installCountingFetch();
    const { container } = await renderRegistrationScreen();

    expect(one(container, '[data-masthead]').textContent).toBe(MASTHEAD_TEXT);
    expect(one(container, 'h1').textContent).toBe(REGISTER_TITLE_TEXT);
    expect(Array.from(container.querySelectorAll('h2')).map((h) => h.textContent)).toEqual([
      ADDRESS_SECTION_HEADING,
      YOU_SECTION_HEADING,
    ]);
    const address = one(container, '[data-register-section="address"]');
    const you = one(container, '[data-register-section="you"]');
    expect(address.querySelector('.hint')?.textContent).toBe(ADDRESS_SECTION_HINT);

    const order = [
      one(container, '[data-masthead]'),
      one(container, 'h1'),
      one(container, '[data-register-section="address"] .hint'),
      one(container, '[data-map-frame] [data-town-map]'),
      one(container, '[data-map-legend]'),
      one(container, '[data-candidate-list]'),
      one(container, 'input[name="email"]'),
      one(container, 'input[name="password"]'),
      one(container, 'input[name="age"]'),
      one(container, '[data-birthday]'),
      one(container, '[data-immutable-notice]'),
      one(container, 'input[name="immutable-confirm"]'),
      submitButton(container),
    ];
    for (let i = 0; i + 1 < order.length; i++) {
      expect(before(order[i]!, order[i + 1]!), `${i} 番目と ${i + 1} 番目の順`).toBe(true);
    }
    // 住所の節に地図と一覧、あなたのことの節に入力と送るボタン。誕生日の注意書きは誕生日の枠の中。
    for (const sel of ['[data-town-map]', '[data-map-legend]', '[data-candidate-list]']) {
      expect(address.contains(container.querySelector(sel)), sel).toBe(true);
    }
    for (const sel of ['input[name="email"]', '[data-birthday]', '[data-immutable-notice]', 'button[type="submit"]']) {
      expect(you.contains(container.querySelector(sel)), sel).toBe(true);
    }
    expect(one(container, '[data-birthday-notice]').closest('[data-birthday]')).not.toBeNull();
    expect(one(container, '[data-birthday-notice]').textContent).toBe(BIRTHDAY_NOTICE_TEXT);

    // 入力欄は記入枠（.field）の中で、項目名の札が入力の前。
    for (const name of ['email', 'password', 'age', 'birthday-month', 'birthday-day']) {
      const input = one(container, `[name="${name}"]`);
      const field = input.closest('.field');
      expect(field, name).not.toBeNull();
      expect(field!.firstElementChild!.tagName, name).toBe('SPAN');
    }

    // 主の操作（朱の判子の形のクラス）は「登録する」の 1 つだけで、ボタンも 1 つだけ。
    expect(container.querySelectorAll('.button.primary')).toHaveLength(1);
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(one(container, '.button.primary')).toBe(submitButton(container));
    expect(submitButton(container).textContent).toBe(SUBMIT_LABEL);

    // 候補の一覧の項目と確かめのチェックは選択肢のラベル（.choice）。
    const options = Array.from(container.querySelectorAll('[data-candidate-option]'));
    expect(options.length).toBeGreaterThan(0);
    for (const o of options) expect(o.tagName === 'LABEL' && o.classList.contains('choice')).toBe(true);
    expect(radioOf(container, CAND_A).closest('label.choice')).not.toBeNull();
    expect(one(container, 'input[name="immutable-confirm"]').closest('label.choice')).not.toBeNull();
  });

  it('TC-102 地図の凡例の見本は地図の印と同じ白黒の形で、印の層の外にある', async () => {
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    const legend = one(container, '[data-map-legend]');
    expect(Array.from(legend.querySelectorAll('li > span')).map((s) => s.textContent)).toEqual([
      '住所の候補',
      '選んでいる候補',
      '住んでいる家',
      '空き家',
    ]);
    const expected = [MARK_STYLE.candidate, SELECTED_CANDIDATE_STYLE, MARK_STYLE.occupied, MARK_STYLE.vacant];
    expect(MAP_LEGEND_ITEMS.map((i) => i.style)).toEqual(expected);
    const rects = Array.from(legend.querySelectorAll('svg[data-legend-swatch] rect'));
    expect(rects).toHaveLength(4);
    rects.forEach((r, i) => {
      expect(r.getAttribute('fill')).toBe(expected[i]!.fill);
      expect(r.getAttribute('stroke')).toBe(expected[i]!.stroke);
      expect(Number(r.getAttribute('width'))).toBe(expected[i]!.size);
      expect(Number(r.getAttribute('stroke-width'))).toBe(expected[i]!.strokeWidth);
    });
    expect(legend.querySelector('[data-map-mark]')).toBeNull();
    expect(legend.closest('[data-town-map]')).toBeNull();
    for (const svg of Array.from(legend.querySelectorAll('svg'))) {
      expect(svg.getAttribute('aria-hidden')).toBe('true');
      expect(svg.getAttribute('width')).toBeNull();
    }
  });

  it('TC-102 送れなかったときの文（409・500）は「登録する」の後ろに出る', async () => {
    for (const [status, kind] of [
      [409, 'conflict'],
      [500, 'error'],
    ] as const) {
      const { container, unmount } = await submitWith(status);
      const msg = await waitFor(() => {
        const el = container.querySelector(`[data-registration-status="${kind}"]`);
        if (el === null) throw new Error('文がまだない');
        return el;
      });
      expect(before(submitButton(container), msg), String(status)).toBe(true);
      expect(msg.classList.contains('status')).toBe(true);
      expect(msg.classList.contains('alert')).toBe(true);
      unmount();
      restoreFetch();
    }
  });

  it('TC-102 プロフィールの入力欄は同じ記入枠（.field）の形で、登録の画面には置かない', async () => {
    const profile = render(<ProfileFields />);
    for (const name of ['ニックネーム', '自己紹介']) {
      const input = screen.getByLabelText(name);
      const field = input.closest('.field');
      expect(field, name).not.toBeNull();
      expect(field!.querySelector('label')!.textContent).toBe(name);
      expect(field!.closest('.profile-fields')).not.toBeNull();
    }
    profile.unmount();
    // 登録で送る中身（api.md §7 F-02）にニックネームと自己紹介はないので、登録の画面に欄を置かない。
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    expect(container.querySelector('.profile-fields')).toBeNull();
    expect(container.querySelector('textarea')).toBeNull();
  });
});

describe('TC-102 (2) 画面の CSS の配色・文字・押せるところの高さ', () => {
  const all = CSS_TEXT.map((c) => c.text).join('\n');

  it('TC-102 §4 の表の配色（墨・補いの文・朱の判子・紙）を持つ', () => {
    expect(declOf('.paper-screen', '--ink')).toBe('#1b1a17');
    expect(declOf('.paper-screen', '--muted')).toBe('#47433b');
    expect(declOf('.paper-screen', '--shu')).toBe('#a8321e');
    expect(declOf('.paper-screen', '--paper')).toBe('#efe9da');
    expect(declOf('.paper-screen', 'color')).toBe('var(--ink)');
    expect(declOf('.paper-screen .hint', 'color')).toBe('var(--muted)');
    expect(declOf('.paper-screen .button.primary', 'background-color')).toBe('var(--shu)');
    expect(declOf('.paper-screen .panel', 'background-color')).toBe('var(--paper)');
    for (const c of ['#1b1a17', '#47433b', '#a8321e', '#efe9da']) expect(all.toLowerCase()).toContain(c);
  });

  it('TC-102 §3.4 の明朝とゴシックのフォントの並び・本文 17px・行の高さ 1.85', () => {
    const mincho = declOf('.paper-screen', '--mincho') ?? '';
    const gothic = declOf('.paper-screen', '--gothic') ?? '';
    const inOrder = (value: string, names: string[]) => {
      const idx = names.map((n) => value.indexOf(`"${n}"`));
      expect(idx.every((i) => i >= 0), value).toBe(true);
      expect([...idx].sort((a, b) => a - b)).toEqual(idx);
    };
    inOrder(mincho, ['Hiragino Mincho ProN', 'Yu Mincho', 'BIZ UDPMincho', 'Noto Serif JP']);
    expect(mincho.endsWith('serif')).toBe(true);
    inOrder(gothic, ['Hiragino Sans', 'Yu Gothic', 'BIZ UDPGothic', 'Noto Sans JP', 'Meiryo']);
    expect(gothic.endsWith('sans-serif')).toBe(true);
    expect(declOf('.paper-screen', 'font-family')).toBe('var(--mincho)');
    expect(declOf('.paper-screen', 'font-size')).toBe('17px');
    expect(declOf('.paper-screen', 'line-height')).toBe('1.85');
    // ラベル（項目名の札）とボタンはゴシック。
    expect(declOf('.paper-screen .field > span', 'font-family')).toBe('var(--gothic)');
    expect(declOf('.paper-screen .button', 'font-family')).toBe('var(--gothic)');
  });

  it('TC-102 押せるところ（ボタン・候補の一覧の項目・選択肢のラベル・入力欄）の高さは 44px 以上', () => {
    const minHeight = (sel: string) => lengthsOf(declOf(sel, 'min-height') ?? '')[0] ?? 0;
    expect(minHeight('.paper-screen .button')).toBeGreaterThanOrEqual(44);
    expect(minHeight('.paper-screen .choice')).toBeGreaterThanOrEqual(44);
    for (const sel of [
      '.paper-screen input[type="email"]',
      '.paper-screen input[type="password"]',
      '.paper-screen input[type="number"]',
      '.paper-screen select',
    ]) {
      expect(minHeight(sel), sel).toBeGreaterThanOrEqual(44);
    }
  });

  it('TC-102 14px より小さい字を置かない', () => {
    expect(smallFonts(RULES)).toEqual([]);
    // 当て方が空振りしていない。
    expect(smallFonts(parseRules('probe', '.paper-screen .x { font-size: 0.75rem; }'))).toHaveLength(1);
    expect(smallFonts(parseRules('probe', '.paper-screen .x { font-size: 13px; }'))).toHaveLength(1);
  });
});

describe('TC-102 (3) 外の読み込みと 360px を超える固定の幅がない', () => {
  it('TC-102 CSS に外の URL・@import・外のフォントがなく、url( は data: だけ', () => {
    for (const { file, text } of CSS_TEXT) expect(externalLoads(text), file).toEqual([]);
    // 当て方が空振りしていない。
    expect(externalLoads('.a { background: url("https://example.invalid/a.png"); }').length).toBeGreaterThan(0);
    expect(externalLoads('@import "x.css";')).toContain('@import');
    expect(externalLoads('@font-face { font-family: x; src: local(x); }')).toContain('@font-face');
    expect(externalLoads('.a { background: url(a.png); }')).toContain('data: でない url(');
  });

  it('TC-102 CSS の選択子は画面の根 .paper-screen の下に限る（地図の画面などに効かない）', () => {
    expect(RULES.length).toBeGreaterThan(10);
    expect(unscopedSelectors(RULES)).toEqual([]);
    expect(unscopedSelectors(parseRules('probe', 'body { margin: 0; } .button { color: red; }'))).toEqual([
      'body',
      '.button',
    ]);
  });

  it('TC-102 CSS と描いた画面に 360px を超える固定の幅と touch-action がなく、マークアップに外の URL がない', async () => {
    expect(overWideDecls(RULES)).toEqual([]);
    for (const { file, text } of CSS_TEXT) expect(/touch-action/i.test(stripCssComments(text)), file).toBe(false);
    installCountingFetch();
    const { container } = await renderRegistrationScreen();
    expect(overWideElements(container)).toEqual([]);
    expect(container.innerHTML).not.toMatch(/https?:\/\//);
    // 当て方が空振りしていない。
    expect(overWideDecls(parseRules('probe', '.paper-screen .x { min-width: 400px; }'))).toHaveLength(1);
    expect(overWideDecls(parseRules('probe', '.paper-screen .x { width: 361px; }'))).toHaveLength(1);
    const probe = document.createElement('div');
    probe.innerHTML = '<div style="width: 1550px"></div><img width="1550" height="10">';
    expect(overWideElements(probe)).toHaveLength(2);
  });
});

describe('TC-102 (4) 決まった文が変わらない', () => {
  const FIXED: [string, string][] = [
    [BIRTHDAY_NOTICE_TEXT, 'この町での誕生日です（本当の日でなくてかまいません）'],
    [IMMUTABLE_NOTICE_TEXT, '年齢と誕生日はあとから変えられません'],
    [IMMUTABLE_CONFIRM_LABEL, '年齢と誕生日があとから変えられないことを確かめました'],
    [REGISTRATION_ACCEPTED_TEXT, '確認のメールを送りました。メールの案内に沿って登録を済ませてください'],
    [REGISTRATION_CONFLICT_TEXT, 'この住所は選べませんでした。ほかの住所を選んでください'],
    [REGISTRATION_ERROR_TEXT, '登録できませんでした。入力を確かめて、時間をおいてからもう一度送ってください'],
    [CANDIDATES_ERROR_TEXT, '住所の候補を読み込めませんでした。地図の空き家の印から選べます'],
    [SELECTED_ADDRESS_PREFIX, '選んだ住所: '],
    [CANDIDATE_LIST_LEGEND, '住所の候補'],
  ];

  it('TC-102 決まった文の定数が notes.md §3 と確かめたモックの文のまま', () => {
    const mock = read(MOCK_HTML);
    for (const [actual, text] of FIXED) {
      expect(actual).toBe(text);
      expect(mock, text).toContain(text);
    }
    expect(PICKER_LOADING_TEXT).toBe('住所の候補を読み込んでいます');
    for (const t of [REGISTER_TITLE_TEXT, ADDRESS_SECTION_HINT, SUBMIT_LABEL, MASTHEAD_TEXT]) expect(mock).toContain(t);
  });

  it('TC-102 送ったあと・409・候補を読み込めなかったとき・候補でない空き家を選んだときに、同じ文で出る', async () => {
    // 送ったあと（201）: フォームを消して文だけ。
    let r = await submitWith(201);
    const accepted = await waitFor(() => {
      const el = r.container.querySelector('[data-registration-status="accepted"]');
      if (el === null) throw new Error('文がまだない');
      return el;
    });
    expect(accepted.textContent).toBe(REGISTRATION_ACCEPTED_TEXT);
    expect(r.container.querySelector('form')).toBeNull();
    expect(r.container.querySelector('[data-masthead]')).not.toBeNull();
    r.unmount();
    restoreFetch();

    // 409。
    r = await submitWith(409);
    const c409 = r.container;
    await waitFor(() =>
      expect(c409.querySelector('[data-registration-status="conflict"]')?.textContent).toBe(REGISTRATION_CONFLICT_TEXT),
    );
    r.unmount();
    restoreFetch();

    // 候補を読み込めなかったとき。
    installCountingFetch({ [CANDIDATES]: () => json(500, { error: 'x' }) });
    r = await renderRegistrationScreen();
    expect(one(r.container, '[data-picker-status="candidates-error"]').textContent).toBe(CANDIDATES_ERROR_TEXT);
    r.unmount();
    restoreFetch();

    // 候補でない空き家を選んだとき。
    const user = userEvent.setup();
    installCountingFetch();
    const container = (await renderRegistrationScreen()).container;
    await user.click(vacantOption(container, VACANT_1));
    const chosen = one(container, '[data-selected-address]');
    expect(chosen.textContent).toBe(`${SELECTED_ADDRESS_PREFIX}${VACANT_1}`);
    expect(chosen.classList.contains('status')).toBe(true);
  });
});
