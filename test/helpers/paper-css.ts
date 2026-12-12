// 画面の CSS（src/client/paper.css など）のファイルの宣言を読む道具（TC-102・TC-103）。jsdom は CSS の描画を計算しないので、
// 見た目の決まり（配色・文字・幅・効く範囲）はファイルの宣言を読んで確かめる。
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/** スマホの幅の下限（ADR-0114 の D2）。 */
export const PHONE_WIDTH = 360;

export function read(path: string): string {
  return readFileSync(resolve(process.cwd(), path), 'utf8');
}

export interface Rule {
  readonly file: string;
  readonly selectors: string[];
  readonly decls: Map<string, string>;
}

export function stripCssComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** いちばん内側の規則（@media の中を含む）を「選択子 { 宣言 }」に分ける。 */
export function parseRules(file: string, text: string): Rule[] {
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

/** CSS のファイルを読んで規則に分ける。 */
export function loadCss(files: readonly string[]) {
  const texts = files.map((file) => ({ file, text: read(file) }));
  const rules = texts.flatMap(({ file, text }) => parseRules(file, text));
  /** その選択子を持つ規則のうち、その性質を宣言した最後の規則の値（同じ選択子が複数の規則にあるため）。 */
  const declOf = (selector: string, prop: string): string | undefined =>
    rules.filter((x) => x.selectors.includes(selector) && x.decls.has(prop)).at(-1)?.decls.get(prop);
  return { texts, rules, declOf };
}

/** 長さを px にする（rem・em は 16px として数える）。 */
function toPx(n: string, unit: string): number {
  return unit === 'px' ? Number(n) : Number(n) * 16;
}

/** 宣言の値にある長さ（px・rem・em）をすべて px にして返す。 */
export function lengthsOf(value: string): number[] {
  return [...value.matchAll(/(-?[0-9.]+)(px|rem|em)\b/g)].map(([, n, u]) => toPx(n!, u!));
}

/** 14px より小さい font-size の宣言の説明（なければ空）。 */
export function smallFonts(rules: readonly Rule[]): string[] {
  const out: string[] = [];
  for (const r of rules) {
    const v = r.decls.get('font-size');
    if (v === undefined) continue;
    for (const px of lengthsOf(v)) if (px < 14) out.push(`${r.selectors.join(', ')} font-size: ${v}`);
  }
  return out;
}

/** 360px を超える固定の幅（px の width・min-width）の宣言の説明（なければ空）。 */
export function overWideDecls(rules: readonly Rule[]): string[] {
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
export function externalLoads(text: string): string[] {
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
export function unscopedSelectors(rules: readonly Rule[]): string[] {
  return rules
    .flatMap((r) => r.selectors)
    .filter((s) => !(s === '.paper-screen' || s.startsWith('.paper-screen ') || s === 'body:has(.paper-screen)'));
}

/** DOM で 360px を超える固定の幅（style の px の width・min-width と width の属性）を持つ要素（TC-092 と同じ当て方）。 */
export function overWideElements(container: Element): string[] {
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

export function before(a: Element, b: Element): boolean {
  return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
}

export function one(container: Element, selector: string): Element {
  const all = container.querySelectorAll(selector);
  if (all.length !== 1) throw new Error(`${selector} が 1 つでない（${all.length} 個）`);
  return all[0]!;
}
