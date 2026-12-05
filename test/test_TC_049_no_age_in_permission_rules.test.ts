import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, test } from 'vitest';
import { RATE_LIMIT_ROUTES, RATE_LIMIT_RULES } from '../src/rate-limit/rules.js';

// TC-049（FR-113、単体）: 権限の規則の定義に年齢の条件がない（ADR-0057 の D1・D2、security.md §3.5・§4.2、YGO-114）。
// - 流量の制限の規則と経路の対応（rate-limit/rules.ts）に、年齢と誕生日の項目・キーがない。
// - src を注意書きを除いて走査し、年齢と誕生日の識別子が出るのは、登録の経路・登録の処理・年齢の計算・本人のプロフィールの
//   4 つのファイルと、クライアントのモジュールの登録の入力の検査（client/api/registrations.ts、FR-129・YGO-158。
//   登録の画面の入力を送る本文にするだけで、権限の規則ではない）だけ。認証（http/session-auth.ts・domain/auth/）と
//   流量の制限（rate-limit/）のコードには出ない。
// DB・ネットワークは使わない。

const AGE_IDENT =
  /(?<![\w$])(age|birthday|age_at_registration|age_base_date|birthday_month|birthday_day|ageAtRegistration|ageBaseDate|birthdayMonth|birthdayDay|currentAge|AgeSource|parseBirthday)(?![\w$])/;

const ALLOWED = [
  'src/routes/registrations.ts',
  'src/domain/registrations/register.ts',
  'src/domain/residents/age.ts',
  'src/domain/residents/me.ts',
  'src/client/api/registrations.ts',
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (e.name.endsWith('.ts')) out.push(relative('.', p).split(sep).join('/'));
  }
  return out;
}

/** 注意書き（`/* … *\/` と、行の頭か空白のあとの `//` から行の終わりまで）を除く。URL の `https://` は残す。 */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

describe('TC-049 権限の規則に年齢の条件がない', () => {
  test('TC-049 流量の制限の規則と経路の対応に、年齢と誕生日の項目もキーもない', () => {
    const text = JSON.stringify({ RATE_LIMIT_RULES, RATE_LIMIT_ROUTES });
    expect(text).not.toMatch(/age|birthday/i);
    for (const r of Object.values(RATE_LIMIT_RULES)) {
      expect(Object.keys(r).sort()).toEqual(['limit', 'name', 'subject', 'windowSeconds']);
      expect(['ip', 'email', 'resident', 'resident_or_ip']).toContain(r.subject);
    }
  });

  test('TC-049 年齢と誕生日の識別子は決まった 5 つのファイルにだけあり、認証と流量の制限のコードにはない', () => {
    const files = sourceFiles('src');
    expect(files).toContain('src/http/session-auth.ts');
    expect(files).toContain('src/rate-limit/rules.ts');
    const hits = files.filter((f) => AGE_IDENT.test(stripComments(readFileSync(f, 'utf8')))).sort();
    expect(hits).toEqual([...ALLOWED].sort());
    for (const f of files.filter((x) => /^src\/(http|rate-limit|domain\/auth)\//.test(x))) {
      expect(stripComments(readFileSync(f, 'utf8')), f).not.toMatch(AGE_IDENT);
    }
  });
});
