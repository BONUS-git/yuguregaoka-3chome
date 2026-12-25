// TC-110（NFR-113・REQ-049、単体、YGO-192）: M1 の設計の文書の確かめ。
// M1 の経路・表・ジョブ・画面が `.ai/api.md`・`.ai/db.md`・`.ai/async.md`・`.ai/design/` と `.ai/features.md` に
// 型と例外の応答まで書かれ、`.ai/diagrams/m1-er.md`・`.ai/diagrams/m1-registration-sequence.md` が文書と食い違わないこと。
// 何を正とするか [assumed]: 経路 = アプリのルートの一覧、表 = migrations/*.sql の CREATE TABLE、
// ジョブ = M1_QUEUES のキー、画面 = design/notes.md §2 の M1 の行。
// 見つからない名前と食い違いは、名前を出して失敗にする（expect(一覧).toEqual([])）。DB・ネットワークは使わない。
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { M1_QUEUES } from '../src/jobs/queues.js';
import { appRouteKeys } from './helpers/m1-routes.js';

const read = (p: string): string => readFileSync(p, 'utf8');
const API_MD = read('.ai/api.md');
const DB_MD = read('.ai/db.md');
const ASYNC_MD = read('.ai/async.md');
const FEATURES_MD = read('.ai/features.md');
const NOTES_MD = read('.ai/design/notes.md');
const ROADMAP_MD = read('.ai/roadmap.md');
const ER_MD = read('.ai/diagrams/m1-er.md');
const SEQ_MD = read('.ai/diagrams/m1-registration-sequence.md');

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** md の start の行から、次の end の行の前まで。start がなければ失敗にする。 */
function sectionBetween(md: string, start: string, end: string): string {
  const i = md.indexOf(start);
  expect(i, `見出し ${start.trim()} がない`).toBeGreaterThanOrEqual(0);
  const j = md.indexOf(end, i + start.length);
  return j < 0 ? md.slice(i) : md.slice(i, j);
}

function mermaidOf(md: string): string {
  const m = /```mermaid\n([\s\S]*?)\n```/.exec(md);
  expect(m, 'mermaid のブロック').not.toBeNull();
  return m![1]!;
}

// ---- 表 ----

interface Col {
  readonly name: string;
  readonly type: string;
}
type Tables = Map<string, Col[]>;

/** 型は小文字にそろえ、bool と boolean・int と integer を同じとみなす。 */
function normType(t: string): string {
  const l = t.toLowerCase();
  if (l === 'bool') return 'boolean';
  if (l === 'int') return 'integer';
  return l;
}

const SQL_TYPE = /^(\w+) (uuid|text|smallint|date|timestamptz|bytea|int|bigint|boolean)\b/;

/** migrations/*.sql の CREATE TABLE の表と列（名前の順に読む）。 */
function migrationTables(): Tables {
  const tables: Tables = new Map();
  const files = readdirSync('migrations')
    .filter((f) => f.endsWith('.sql'))
    .sort();
  for (const f of files) {
    const sql = read(join('migrations', f));
    for (const m of sql.matchAll(/^CREATE TABLE (\w+) \(\n([\s\S]*?)\n\);/gm)) {
      const cols: Col[] = [];
      for (const raw of m[2]!.split('\n')) {
        const line = raw.replace(/--.*$/, '').trim();
        const c = SQL_TYPE.exec(line);
        if (c) cols.push({ name: c[1]!, type: normType(c[2]!) });
      }
      tables.set(m[1]!, cols);
    }
  }
  return tables;
}

/** db.md §2 の `#### \`name\`` の節（次の見出しか区切り線まで）。 */
function dbSection(db: string, table: string): string {
  const start = `#### \`${table}\``;
  const i = db.indexOf(start);
  if (i < 0) return '';
  const rest = db.slice(i + start.length);
  const end = /\n(?:#{2,4} |---)/.exec(rest);
  return end ? rest.slice(0, end.index) : rest;
}

function dbTables(db: string, names: readonly string[]): Tables {
  const tables: Tables = new Map();
  for (const t of names) {
    const cols: Col[] = [];
    for (const m of dbSection(db, t).matchAll(/^\| `(\w+)` (\w+)/gm)) {
      cols.push({ name: m[1]!, type: normType(m[2]!) });
    }
    tables.set(t, cols);
  }
  return tables;
}

/** ER 図の表と列。 */
function erTables(er: string): Tables {
  const tables: Tables = new Map();
  let cur: Col[] | null = null;
  for (const line of mermaidOf(er).split('\n')) {
    const open = /^\s+(\w+) \{$/.exec(line);
    if (open) {
      cur = [];
      tables.set(open[1]!, cur);
      continue;
    }
    if (/^\s+\}$/.test(line)) {
      cur = null;
      continue;
    }
    const c = cur ? /^\s+(\w+) (\w+)/.exec(line) : null;
    if (c && cur) cur.push({ name: c[2]!, type: normType(c[1]!) });
  }
  return tables;
}

/** ER 図の関係の行 `A ||--o{ B`・`A ||--|| B`（A が親、B が子）。 */
function erRelations(er: string): Array<{ parent: string; child: string }> {
  return [...mermaidOf(er).matchAll(/^\s+(\w+) \|\|--(?:o\{|\|\|) (\w+) :/gm)].map((m) => ({
    parent: m[1]!,
    child: m[2]!,
  }));
}

/** `m1-er.md` の頭の文に並べた表。 */
function erIntroTables(er: string): string[] {
  const line = er.split('\n').find((l) => l.startsWith('M1 で作る表と'));
  expect(line, 'm1-er.md の頭の文（M1 で作る表と…）').toBeDefined();
  return [...line!.matchAll(/`(\w+)`/g)].map((m) => m[1]!);
}

/** a にあって b にない名前と、b にもあるが型が違う列。 */
function columnDiff(a: Tables, aLabel: string, b: Tables, bLabel: string, onlySubset: boolean): string[] {
  const out: string[] = [];
  for (const [table, cols] of a) {
    const other = b.get(table);
    if (!other) {
      out.push(`表 ${table}: ${aLabel} にあって ${bLabel} にない`);
      continue;
    }
    for (const c of cols) {
      const o = other.find((x) => x.name === c.name);
      if (!o) out.push(`${table}.${c.name}: ${aLabel} にあって ${bLabel} にない`);
      else if (o.type !== c.type) out.push(`${table}.${c.name}: 型が違う（${aLabel} ${c.type}／${bLabel} ${o.type}）`);
    }
    if (!onlySubset) {
      for (const o of other) {
        if (!cols.some((x) => x.name === o.name)) out.push(`${table}.${o.name}: ${bLabel} にあって ${aLabel} にない`);
      }
    }
  }
  return out;
}

/** 図の table.column が db.md §2 のその表にない名前。 */
function unknownColumns(refs: ReadonlyArray<readonly [string, string]>, db: Tables): string[] {
  return refs
    .filter(([t, c]) => !(db.get(t) ?? []).some((x) => x.name === c))
    .map(([t, c]) => `${t}.${c} が db.md §2 にない`);
}

// ---- 経路 ----

interface RouteRow {
  readonly method: string;
  readonly path: string;
  readonly statuses: string[];
}

/** api.md §7 の経路の表の行（`| \`GET\` | \`/api/v1/…\` | 要約 | 200, 429 | FR … |`）。 */
function docRoutes(api7: string): RouteRow[] {
  const rows: RouteRow[] = [];
  for (const m of api7.matchAll(/^\| `(GET|POST|PUT|PATCH|DELETE)` \| `(\/api\/[^`]+)` \| .*$/gm)) {
    const s = /\| (\d{3}(?:, \d{3})*) \| [^|]*\|\s*$/.exec(m[0]);
    rows.push({ method: m[1]!, path: m[2]!, statuses: s ? s[1]!.split(', ') : [] });
  }
  return rows;
}

/** api.md §5 の表: 状態コード → 行の本文。 */
function errorRows(api5: string): Map<string, string> {
  const rows = new Map<string, string>();
  for (const m of api5.matchAll(/^\| (\d{3}) \| (.*) \|$/gm)) rows.set(m[1]!, m[2]!);
  return rows;
}

const toDocPath = (p: string): string => p.replace(/:(\w+)/g, '{$1}');

/** アプリの経路（`METHOD path`）のうち、§7 にない・状態コードが足りない・§5 にないコードがあるもの。 */
function routeProblems(keys: readonly string[], api7: string, api5: string): string[] {
  const rows = docRoutes(api7);
  const errors = errorRows(api5);
  const out: string[] = [];
  for (const key of keys) {
    const [method, rawPath] = key.split(' ') as [string, string];
    const path = toDocPath(rawPath);
    if (!path.startsWith('/api/')) {
      if (!api7.includes(path)) out.push(`${method} ${path} が api.md §7 の本文にない`);
      continue;
    }
    const row = rows.find((r) => r.method === method && r.path === path);
    if (!row) {
      out.push(`${method} ${path} が api.md §7 の表にない`);
      continue;
    }
    if (!row.statuses.some((s) => s.startsWith('2'))) out.push(`${method} ${path} の状態コードに 2xx がない`);
    if (!row.statuses.some((s) => s.startsWith('4'))) out.push(`${method} ${path} の状態コードに 4xx がない`);
    for (const s of row.statuses) {
      if (!s.startsWith('2') && !errors.has(s)) out.push(`${method} ${path} の ${s} が api.md §5 の表にない`);
    }
  }
  return out;
}

const API7 = sectionBetween(API_MD, '\n## §7 ', '\n## §8 ');
const API5 = sectionBetween(API_MD, '\n## §5 ', '\n## §6 ');

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

describe('TC-110 M1 の設計の文書の確かめ', () => {
  test('TC-110 経路: アプリの経路が api.md §7 にあり、状態コードに 2xx と 4xx があり、2xx でないコードが §5 にある', async () => {
    app = buildApp();
    await app.ready();
    const keys = appRouteKeys(app);
    expect(keys.length).toBeGreaterThan(0);
    expect(routeProblems(keys, API7, API5)).toEqual([]);
  });

  test('TC-110 表: migrations・ER 図・m1-er.md の頭の文の表が同じで、列と型が db.md §2 と合う', () => {
    const mig = migrationTables();
    const names = [...mig.keys()].sort();
    expect(names.length).toBeGreaterThan(0);
    const er = erTables(ER_MD);
    expect([...er.keys()].sort()).toEqual(names);
    expect(erIntroTables(ER_MD).sort()).toEqual(names);
    const db = dbTables(DB_MD, names);
    // db.md §2 の列は migrations の列と同じ（表・列・型）。
    expect(columnDiff(db, 'db.md §2', mig, 'migrations', false)).toEqual([]);
    // ER 図の列は db.md §2 の列の一部で、型が同じ。
    expect(columnDiff(er, 'ER 図', db, 'db.md §2', true)).toEqual([]);
    // 関係の行 A ||--o{ B について、B に FK→A の列がある。
    const relations = erRelations(ER_MD);
    expect(relations.length).toBeGreaterThan(0);
    const noFk = relations
      .filter((r) => !dbSection(DB_MD, r.child).includes(`FK→${r.parent}`))
      .map((r) => `${r.child} に FK→${r.parent} の列が db.md §2 にない`);
    expect(noFk).toEqual([]);
  });

  test('TC-110 ジョブ: M1_QUEUES の各キューが async.md §2・§4・§5 にあり、値が合い、J18 の kind がそろう', () => {
    const problems: string[] = [];
    const names = Object.keys(M1_QUEUES) as Array<keyof typeof M1_QUEUES>;
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const n = esc(name);
      const row = new RegExp(`^\\| (J\\d+) \\| \`${n}\` \\|.*$`, 'm').exec(ASYNC_MD);
      if (!row) {
        problems.push(`${name} の行が async.md §2 にない`);
        continue;
      }
      const id = row[1]!;
      const cells = row[0].split('|').map((c) => c.trim());
      if ((cells[4] ?? '') === '') problems.push(`${name}（${id}）の入力の列が async.md §2 で空`);
      if (!new RegExp(`^### ${id} — .*（\`${n}\`）`, 'm').test(ASYNC_MD)) {
        problems.push(`${name} の見出し「### ${id} — …（\`${name}\`）」が async.md §4 にない`);
      }
      const cfg = new RegExp(`^\\| ${id} \`${n}\` \\| (\\d+) \\|[^|]*\\| (\\d+) \\|`, 'm').exec(ASYNC_MD);
      if (!cfg) {
        problems.push(`${name}（${id}）の行が async.md §5 の表にない`);
        continue;
      }
      if (Number(cfg[1]) !== M1_QUEUES[name].retryLimit) {
        problems.push(`${name} の retryLimit が違う（async.md ${cfg[1]}／M1_QUEUES ${M1_QUEUES[name].retryLimit}）`);
      }
      if (Number(cfg[2]) !== M1_QUEUES[name].expireInSeconds) {
        problems.push(`${name} の expireInSeconds が違う（async.md ${cfg[2]}／M1_QUEUES ${M1_QUEUES[name].expireInSeconds}）`);
      }
    }
    const j18 = sectionBetween(ASYNC_MD, '\n### J18 — ', '\n## ');
    const j18Part = j18.slice(1).split(/\n#{2,3} /)[0]!;
    for (const kind of [
      'email_verification',
      'password_reset',
      'email_change',
      'email_change_notice',
      'registration_attempt_notice',
    ]) {
      if (!j18Part.includes(`\`${kind}\``)) problems.push(`J18 の kind ${kind} が async.md §4 J18 にない`);
    }
    // シーケンス図に出るジョブが M1_QUEUES にある。
    const seqJobs = [...new Set([...mermaidOf(SEQ_MD).matchAll(/\bJ\d+\b/g)].map((m) => m[0]))];
    expect(seqJobs.length).toBeGreaterThan(0);
    for (const j of seqJobs) {
      const row = new RegExp(`^\\| ${j} \\| \`([^\`]+)\` \\|`, 'm').exec(ASYNC_MD);
      if (!row) problems.push(`シーケンス図の ${j} が async.md §2 にない`);
      else if (!(row[1]! in M1_QUEUES)) problems.push(`シーケンス図の ${j}（${row[1]}）が M1_QUEUES にない`);
    }
    expect(problems).toEqual([]);
  });

  test('TC-110 画面: 登録・地図・プロフィールが notes.md §2 の M1 の行とモックにあり、例外の見本と features.md の段階がある', () => {
    const problems: string[] = [];
    const notes2 = sectionBetween(NOTES_MD, '\n## 2. ', '\n## 3. ');
    const screens = [...notes2.matchAll(/^\| `([^`]+)` \| ([^|]*)\| ([^|]*)\| ([^|]*)\|/gm)].map((m) => ({
      file: m[1]!,
      title: m[2]!.trim(),
      m: m[3]!.trim(),
    }));
    const roots = readdirSync('.ai/design/mock', { withFileTypes: true })
      .filter((d) => d.isDirectory() && existsSync(join('.ai/design/mock', d.name, 'register.html')))
      .map((d) => join('.ai/design/mock', d.name));
    expect(roots.length, 'register.html のあるモックのディレクトリ').toBeGreaterThan(0);
    const mock = roots[0]!;

    for (const file of ['register.html', 'map.html', 'profile.html']) {
      const s = screens.find((x) => x.file === file);
      if (!s) {
        problems.push(`${file} の行が notes.md §2 にない`);
        continue;
      }
      if (s.m !== 'M1') problems.push(`${file} の M の列が M1 でない（${s.m}）`);
      const path = join(mock, file);
      if (!existsSync(path)) {
        problems.push(`${file} のモックがない`);
        continue;
      }
      const h1 = /<h1 class="page-title">([^<]*)<\/h1>/.exec(read(path));
      if (!h1) problems.push(`${file} に <h1 class="page-title"> がない`);
      else if (h1[1]!.trim() !== s.title) problems.push(`${file} の h1「${h1[1]}」が notes.md §2 の画面「${s.title}」と違う`);
    }
    for (const s of screens.filter((x) => x.m === 'M1' && x.file.endsWith('.html'))) {
      if (!existsSync(join(mock, s.file))) problems.push(`M1 の画面 ${s.file} のモックがない`);
    }
    const register = read(join(mock, 'register.html'));
    for (const sample of ['見本: 選べなかったとき', '見本: 送れなかったとき']) {
      if (!register.includes(sample)) problems.push(`register.html に例外の見本「${sample}」がない`);
    }

    const features2 = sectionBetween(FEATURES_MD, '\n## §2 ', '\n## ').split('\n');
    const fs2 = features2.length > 1 ? features2 : [];
    expect(fs2.length, 'features.md §2').toBeGreaterThan(1);
    for (const f of ['F-01', 'F-02', 'F-19']) {
      const row = fs2.find((l) => l.startsWith(`| ${f} |`));
      if (!row) problems.push(`${f} の行が features.md §2 にない`);
      else if (!row.split('|').map((c) => c.trim()).includes('MVP')) problems.push(`${f} の段階の列が MVP でない`);
    }
    expect(problems).toEqual([]);
  });

  test('TC-110 M1 の FR: roadmap.md の M1 の FR が api.md §7・db.md・async.md・notes.md §2・features.md §2 のどこかに出る', () => {
    const line = ROADMAP_MD.split('\n').find((l) => l.startsWith('- M1: '));
    expect(line, 'roadmap.md の「- M1:」の行').toBeDefined();
    const frs = [...new Set(line!.match(/FR-\d{3}/g) ?? [])];
    expect(frs.length).toBeGreaterThan(0);
    const corpus = [
      API7,
      DB_MD,
      ASYNC_MD,
      sectionBetween(NOTES_MD, '\n## 2. ', '\n## 3. '),
      sectionBetween(FEATURES_MD, '\n## §2 ', '\n## '),
    ].join('\n');
    expect(frs.filter((fr) => !corpus.includes(fr)).map((fr) => `${fr} が設計の文書に出ない`)).toEqual([]);
  });

  test('TC-110 シーケンス図: 経路・状態コード・code・table.column が api.md §7・§5・db.md §2 と合う', () => {
    const rows = docRoutes(API7);
    const errors = errorRows(API5);
    const problems: string[] = [];
    interface Req {
      method: string;
      path: string;
      replies: Array<{ status: string; code: string | undefined }>;
    }
    const reqs: Req[] = [];
    const block = mermaidOf(SEQ_MD);
    for (const line of block.split('\n')) {
      const q = /->>C2: (GET|POST|PUT|PATCH|DELETE) (\/api\/[a-z0-9\-/{}]+)/.exec(line);
      if (q) {
        reqs.push({ method: q[1]!, path: q[2]!, replies: [] });
        continue;
      }
      const r = /^\s*C2-->>\w+: (\d{3})(?: ([a-z_]+))?/.exec(line);
      if (r && reqs.length > 0) reqs[reqs.length - 1]!.replies.push({ status: r[1]!, code: r[2] });
    }
    expect(reqs.length).toBeGreaterThan(0);
    for (const q of reqs) {
      const row = rows.find((x) => x.method === q.method && x.path === q.path);
      if (!row) {
        problems.push(`図の ${q.method} ${q.path} が api.md §7 にない`);
        continue;
      }
      for (const r of q.replies) {
        if (!row.statuses.includes(r.status)) {
          problems.push(`図の ${q.method} ${q.path} の ${r.status} が api.md §7 の状態コードの列（${row.statuses.join(', ')}）にない`);
        }
        if (r.code !== undefined && !(errors.get(r.status) ?? '').includes(`\`${r.code}\``)) {
          problems.push(`図の ${r.status} ${r.code} の code が api.md §5 の表にない`);
        }
      }
    }
    const names = [...migrationTables().keys()];
    const db = dbTables(DB_MD, names);
    const refs = [...block.matchAll(/\b([a-z_]+)\.([a-z][a-z0-9_]*[a-z0-9])\b/g)]
      .filter((m) => names.includes(m[1]!))
      .map((m) => [m[1]!, m[2]!] as const);
    expect(refs.length).toBeGreaterThan(0);
    problems.push(...unknownColumns(refs, db));
    expect(problems).toEqual([]);
  });

  test('TC-110 失敗のとき名前が出る: ない列と §7 にない経路は、その名前を返す', () => {
    const db = dbTables(DB_MD, ['residents']);
    expect(unknownColumns([['residents', 'example_col']], db)).toEqual(['residents.example_col が db.md §2 にない']);
    expect(unknownColumns([['residents', 'nickname']], db)).toEqual([]);
    const fakeEr: Tables = new Map([['residents', [{ name: 'example_col', type: 'text' }]]]);
    expect(columnDiff(fakeEr, 'ER 図', db, 'db.md §2', true)).toEqual(['residents.example_col: ER 図 にあって db.md §2 にない']);
    expect(routeProblems(['GET /api/v1/example-missing'], API7, API5)).toEqual([
      'GET /api/v1/example-missing が api.md §7 の表にない',
    ]);
    expect(routeProblems(['GET /api/v1/addresses/candidates'], API7, API5)).toEqual([]);
  });
});
