import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// テストの結果は標準の出力と JUnit XML（test-results/junit.xml）に書く（YGO-062、.ai/environment.md §4.1）。
// skip と todo は通っていないと数える（scripts/check.sh が XML の skipped で失敗させる）。
// テストは 2 つの project に分ける（YGO-131、.ai/environment.md §4.1 の 6）[assumed]:
// - server: test/**/*.test.ts を node の環境で動かす。
// - client: C1 の部品のテスト test/**/*.test.tsx を jsdom の環境で、@vitejs/plugin-react を通して動かす。
// どちらも test/setup.ts（外への接続を失敗させ、ファイルごとの DB と DATABASE_URL を用意する。YGO-076、§4.2）を読み、
// client は加えて test/setup-dom.ts（Testing Library の片付け）を読む。setupFiles は二重に読まれないよう各 project に書く。
export default defineConfig({
  test: {
    reporters: ['default', 'junit'],
    outputFile: { junit: 'test-results/junit.xml' },
    allowOnly: false,
    passWithNoTests: false,
    projects: [
      {
        extends: true,
        test: {
          name: 'server',
          include: ['test/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['test/setup.ts'],
        },
      },
      {
        extends: true,
        plugins: [react()],
        test: {
          name: 'client',
          include: ['test/**/*.test.tsx'],
          environment: 'jsdom',
          setupFiles: ['test/setup.ts', 'test/setup-dom.ts'],
        },
      },
    ],
  },
});
