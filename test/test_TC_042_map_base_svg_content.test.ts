// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import { describe, expect, test } from 'vitest';

// TC-042（FR-103、単体、YGO-118）: 地図の土台の SVG（src/client/map/town-base.svg）の中身を読んで確かめる
// （A-16 (4)(5)(6)、ADR-0083 の D4・D5、ADR-0061 の D2）。
// - 要素は svg・g・rect・text だけで、script・`on*` の属性・style・href がない。外への参照（URL・url()）がない。
// - 色の属性はどれも `none` か R=G=B の色（白・黒・灰色）。
// - 文字は「N番」（N は 1〜90）だけで、号までの住所（`2-5` の形）・住民・入居・空き家・数の語がない。
// 検査が空振りでないことを、わざと悪くした見本で違反が出ることで確かめる。値はどれも偽物（example.invalid）。

const SVG_NS = 'http://www.w3.org/2000/svg';
const BASE_TEXT = readFileSync(new NodeURL('../src/client/map/town-base.svg', import.meta.url), 'utf8');

const ALLOWED_ELEMENTS = new Set(['svg', 'g', 'rect', 'text']);
const ALLOWED_ATTRIBUTES = new Set([
  'xmlns',
  'width',
  'height',
  'viewBox',
  'x',
  'y',
  'fill',
  'stroke',
  'stroke-width',
  'class',
  'font-family',
  'font-size',
]);
const COLOR_ATTRIBUTES = new Set(['fill', 'stroke', 'color', 'stop-color', 'flood-color', 'lighting-color']);
const LABEL = /^(?:[1-9]|[1-8][0-9]|90)番$/;
const FORBIDDEN_WORDS = /住民|人|戸|件|入居|空き家/;

function isGray(value: string): boolean {
  if (value === 'none') return true;
  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (long) return long[1]!.toLowerCase() === long[2]!.toLowerCase() && long[2]!.toLowerCase() === long[3]!.toLowerCase();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return short[1]!.toLowerCase() === short[2]!.toLowerCase() && short[2]!.toLowerCase() === short[3]!.toLowerCase();
  return false;
}

/** 土台の SVG の文字列の違反を、種類の名前を頭に付けて返す（空なら違反なし）。 */
function violationsOf(text: string): string[] {
  const v: string[] = [];
  if (text.includes('<!')) v.push('markup: <! がある（DOCTYPE・CDATA・コメント）');
  if (text.includes('<?')) v.push('markup: <? がある（XML の宣言・処理命令）');
  if (/url\(/i.test(text)) v.push('reference: url( がある');
  const withoutXmlns = text.replace(/\sxmlns(?::[A-Za-z]+)?="[^"]*"/g, '');
  if (/http|\/\//i.test(withoutXmlns)) v.push('reference: http か // がある');
  if (/\d+-\d+/.test(text)) v.push('address: 番-号の形の文字がある');
  if (FORBIDDEN_WORDS.test(text)) v.push('word: 住民・入居・空き家・数の語がある');

  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    v.push('parse: 読むときに誤りが出た');
    return v;
  }
  const root = doc.documentElement;
  if (root.localName !== 'svg' || root.namespaceURI !== SVG_NS) v.push('element: 根が SVG の svg でない');

  let colorCount = 0;
  const labels: string[] = [];
  for (const el of [root, ...Array.from(root.getElementsByTagName('*'))]) {
    if (!ALLOWED_ELEMENTS.has(el.localName) || el.namespaceURI !== SVG_NS) v.push(`element: ${el.localName}`);
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name;
      if (/^on/i.test(attr.localName)) v.push(`event: ${name}`);
      else if (name === 'style') v.push('style: style の属性');
      else if (attr.localName === 'href') v.push(`reference: ${name}`);
      else if (!ALLOWED_ATTRIBUTES.has(name)) v.push(`attribute: ${name}`);
      if (COLOR_ATTRIBUTES.has(name)) {
        colorCount += 1;
        if (!isGray(attr.value.trim())) v.push(`color: ${name}="${attr.value}"`);
      }
    }
    if (el.localName === 'text') labels.push(el.textContent ?? '');
  }
  if (colorCount === 0) v.push('color: 色の属性が 1 つもない');

  // text の要素の外に文字がないこと（空白だけ）。
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    const inText = n.parentElement?.localName === 'text';
    if (!inText && (n.nodeValue ?? '').trim() !== '') v.push(`text: text の外の文字 ${JSON.stringify(n.nodeValue)}`);
  }
  for (const label of labels) {
    if (!LABEL.test(label)) v.push(`text: ${JSON.stringify(label)}`);
  }
  if (labels.length !== 90) v.push(`text: 番のラベルが ${labels.length} 個（90 個でない）`);
  if (new Set(labels).size !== labels.length) v.push('text: 同じ番のラベルが 2 つある');
  return v;
}

describe('TC-042 地図の土台の SVG の中身', () => {
  test('TC-042 本物の土台に違反がない（要素・属性・外への参照・R=G=B の色・「N番」の文字だけ）', () => {
    expect(violationsOf(BASE_TEXT)).toEqual([]);
    // 番のラベルが 1〜90 のちょうど 1 つずつ。
    const doc = new DOMParser().parseFromString(BASE_TEXT, 'image/svg+xml');
    const labels = Array.from(doc.getElementsByTagName('text')).map((t) => t.textContent);
    expect(labels).toEqual(Array.from({ length: 90 }, (_, i) => `${i + 1}番`));
  });

  test('TC-042 ファイルの形: 改行は LF、末尾に改行が 1 つ', () => {
    expect(BASE_TEXT).not.toContain('\r');
    expect(BASE_TEXT.endsWith('</svg>\n')).toBe(true);
    expect(BASE_TEXT.endsWith('\n\n')).toBe(false);
  });

  // 検査が空振りでないこと: 本物の土台を 1 か所だけ悪くした見本で、決まった種類の違反が出る。
  const g = '<g fill="#333333" font-family="sans-serif" font-size="14">';
  const bad: [string, string, string][] = [
    ['script の要素', BASE_TEXT.replace(g, `${g}<script>alert(1)</script>`), 'element: script'],
    ['onload の属性', BASE_TEXT.replace('<svg ', '<svg onload="alert(1)" '), 'event: onload'],
    [
      '外への href',
      BASE_TEXT.replace(g, `${g}<rect x="0" y="0" width="1" height="1" href="https://example.invalid/a.png"/>`),
      'reference:',
    ],
    ['赤の色', BASE_TEXT.replace('fill="#e6e6e6"', 'fill="#ff0000"'), 'color: fill="#ff0000"'],
    ['番-号の形の文字', BASE_TEXT.replace('>1番<', '>2-5<'), 'address:'],
    ['住民と数の文字', BASE_TEXT.replace('>1番<', '>住民 3 人<'), 'word:'],
    ['style の属性', BASE_TEXT.replace('<g fill="#e6e6e6"', '<g style="fill:#e6e6e6" fill="#e6e6e6"'), 'style:'],
    ['url( の参照', BASE_TEXT.replace('fill="#e6e6e6"', 'fill="url(#p)"'), 'reference: url('],
    ['コメント', BASE_TEXT.replace(g, `${g}<!-- note -->`), 'markup: <!'],
    ['XML の宣言', `<?xml version="1.0"?>\n${BASE_TEXT}`, 'markup: <?'],
  ];
  for (const [name, text, kind] of bad) {
    test(`TC-042 悪くした見本（${name}）では違反が出る`, () => {
      expect(text).not.toBe(BASE_TEXT);
      const v = violationsOf(text);
      expect(v.some((s) => s.startsWith(kind)), v.join('\n')).toBe(true);
    });
  }
});
