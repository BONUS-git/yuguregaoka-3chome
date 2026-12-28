// pg-boss のスキーマ（pgboss）と M1 のキューを DB に入れる（YGO-081、async.md §5、environment.md §4.1 の 5）。
// 使い方: node scripts/queue-install.mjs <ソケットのディレクトリ> <DB の名前>
// scripts/check.sh の 5 の段が、ひな型の DB に入れるのに使う。Unix ソケットだけを使い、ネットワークは使わない。
// 本番の起動（web・worker の入口）は src/jobs/install.ts の installQueues で同じ手順を入れる（.ai/gaps.md の G-088）。
import PgBoss from 'pg-boss';
import { M1_QUEUES, QUEUE_SCHEMA } from '../src/jobs/queues.ts';

const [socketDir, database] = process.argv.slice(2);
if (!socketDir || !database || !socketDir.startsWith('/')) {
  console.error('使い方: node scripts/queue-install.mjs <ソケットのディレクトリ（絶対パス）> <DB の名前>');
  process.exit(1);
}

const boss = new PgBoss({
  host: socketDir,
  port: 5432,
  user: 'postgres',
  database,
  schema: QUEUE_SCHEMA,
  supervise: false,
  schedule: false,
  migrate: true,
  max: 1,
});
boss.on('error', (e) => console.error(`pg-boss: ${e.message}`));

try {
  await boss.start();
  for (const [name, settings] of Object.entries(M1_QUEUES)) {
    await boss.createQueue(name, settings);
  }
  await boss.stop({ graceful: false });
} catch (e) {
  console.error(`pg-boss の表とキューを入れられない: ${e instanceof Error ? e.message : String(e)}`);
  try {
    await boss.stop({ graceful: false });
  } catch {
    // 閉じられなくても終了コード 1 で止まる。
  }
  process.exit(1);
}
