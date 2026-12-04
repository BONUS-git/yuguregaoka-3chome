import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { MockMailAdapter } from '../src/adapters/mail/index.js';
import { ADDRESS_POOL } from '../src/domain/addresses/pool.js';
import type { Worker } from '../src/worker.js';
import { type TestApp, buildTestApp, postRegistration, registrationBody } from './helpers/app.js';
import { type M1FlowResult, appRouteKeys, jsonKeys, runM1Flow } from './helpers/m1-routes.js';
import { buildTestWorker, getMe, registerVerifyLogin } from './helpers/verified.js';

// TC-034（FR-094、API、YGO-112）: M1 の経路の要求と応答に、年を含む生年月日・保護者の同意・年齢確認の項目がない
// （A-12、ADR-0027・ADR-0041・ADR-0057）。
// - 年齢 15 の住民で M1 の経路のすべて（app にある経路のすべて）を呼び、どの応答の JSON の項目名とヘッダ名にも当たらない。
//   GET /me の birthday は `MM-DD`（年を含まない）。
// - 登録は 5 項目（address・email・password・age・birthday）だけで受け付け、年齢 0 でも 201。年齢確認・保護者の同意・
//   生年月日の項目を足しても同じ 201 と同じ本文（読まない）。
// - DB の列と src の識別子にも当たらない。
// 値はどれも偽物（example.com・example.invalid・文書用の IP・住所のプールの住所）。ネットワークは使わない。

// 年を含む生年月日・保護者の同意・年齢確認・未成年の区別の名前。`birthday`（月日、FR-127）と `age`（FR-113）は当てない。
const FORBIDDEN_NAME =
  /birth_?(year|date)|date_?of_?birth|(^|[^a-z])dob([^a-z]|$)|parent|guardian|consent|age_?verif|verif(y|ied|ication)_?age|minor|adult|under_?age|birthday_?year/i;

const FORBIDDEN_IDENT =
  /\b(birth_?year|birth_?date|date_?of_?birth|dob|parental\w*|guardian\w*|consent\w*|age_?verif\w*|verify_?age|is_?minor|is_?adult|minor|adult|under_?age)\b/i;

const SUBJECT = ADDRESS_POOL[1101]!;
const NEIGHBOR = ADDRESS_POOL[1102]!;

let t: TestApp;
let worker: Worker;
let mail: MockMailAdapter;
let flow: M1FlowResult;

beforeAll(async () => {
  t = await buildTestApp();
  ({ worker, mail } = await buildTestWorker(t));
  await registerVerifyLogin(t, worker, mail, NEIGHBOR);
  flow = await runM1Flow(t, worker, mail, { address: SUBJECT, age: 15, birthday: '04-01', neighbor: NEIGHBOR });
});

afterAll(async () => {
  await worker.stop();
  await t.close();
});

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(relative('.', p).split(sep).join('/'));
  }
  return out;
}

/** 注意書きを除く（TC-049 と同じ）。 */
function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

describe('TC-034 年を含む生年月日・保護者の同意・年齢確認の項目がない', () => {
  test('TC-034 M1 の経路の流れが app のすべての経路を呼んでいる', () => {
    const called = [...new Set(flow.steps.map((s) => s.route))].sort();
    expect(called).toEqual(appRouteKeys(t.app));
    // 組み直しが空振りしていない。
    expect(called).toContain('GET /api/v1/profiles/:address');
    expect(called).toContain('DELETE /api/v1/sessions/:id');
  });

  test('TC-034 どの応答の JSON の項目名とヘッダ名にも当たらず、GET /me の birthday は年を含まない', () => {
    let jsonNames = 0;
    for (const { name, res } of flow.steps) {
      const keys = jsonKeys(res);
      jsonNames += keys.length;
      expect(keys.filter((k) => FORBIDDEN_NAME.test(k)), name).toEqual([]);
      expect(Object.keys(res.headers).filter((h) => FORBIDDEN_NAME.test(h)), name).toEqual([]);
    }
    expect(jsonNames).toBeGreaterThan(0);
    const me = flow.steps.find((s) => s.name === 'me')!.res.json() as Record<string, unknown>;
    expect(Object.keys(me).sort()).toEqual(['address', 'age', 'bio', 'birthday', 'nickname']);
    expect(me.birthday).toBe('04-01');
    expect(String(me.birthday)).toMatch(/^[0-9]{2}-[0-9]{2}$/);
  });

  test('TC-034 登録の要求は 5 項目だけで受け付け（年齢 0 でも 201）、年齢確認・保護者の同意・生年月日の項目を足しても同じ応答', async () => {
    const plain = registrationBody(ADDRESS_POOL[1103]!, { age: 0 });
    expect(Object.keys(plain).sort()).toEqual(['address', 'age', 'birthday', 'email', 'password']);
    const a = await postRegistration(t, plain);
    expect(a.statusCode).toBe(201);

    const extra = {
      ...registrationBody(ADDRESS_POOL[1104]!, { age: 0 }),
      birth_date: '2026-04-01',
      birth_year: 2026,
      parental_consent: true,
      age_verified: true,
    };
    const b = await postRegistration(t, extra);
    expect(b.statusCode).toBe(201);
    expect(b.body).toBe(a.body);
    expect(b.headers['content-type']).toBe(a.headers['content-type']);
    expect(b.headers['cache-control']).toBe(a.headers['cache-control']);
  });

  test('TC-034 DB の表に年を含む生年月日・保護者の同意・年齢確認の列がない', async () => {
    const r = await t.db.query<{ table: string; column: string }>(
      `SELECT table_name AS "table", column_name AS "column" FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const columns = r.rows.map((x) => x.column);
    // 走査が空振りしていない（年齢と誕生日の列はある）。
    expect(columns).toContain('age_at_registration');
    expect(columns).toContain('birthday_month');
    expect(r.rows.filter((x) => FORBIDDEN_NAME.test(x.column))).toEqual([]);
  });

  test('TC-034 src に年を含む生年月日・保護者の同意・年齢確認の識別子がない', () => {
    const files = sourceFiles('src');
    expect(files).toContain('src/routes/registrations.ts');
    expect(files).toContain('src/domain/registrations/register.ts');
    for (const f of files) {
      expect(stripComments(readFileSync(f, 'utf8')).match(FORBIDDEN_IDENT)?.[0], f).toBeUndefined();
    }
    // 当て方が空振りしていない（verificationMessage のような名前には当てず、date_of_birth には当てる）。
    expect('const verificationMessage = 1;').not.toMatch(FORBIDDEN_IDENT);
    expect('const date_of_birth = 1;').toMatch(FORBIDDEN_IDENT);
  });

  test('TC-034 年齢 0 の住民も GET /me が 200', async () => {
    // 前のテストの登録が積んだ J18 を除く（registerVerifyLogin は最初のジョブを動かす）。
    await t.db.query('DELETE FROM pgboss.job');
    mail.clear();
    const v = await registerVerifyLogin(t, worker, mail, ADDRESS_POOL[1105]!, { age: 0 });
    const me = await getMe(t, v.cookie);
    expect(me.statusCode).toBe(200);
    expect((me.json() as { age: number }).age).toBe(0);
  });
});
