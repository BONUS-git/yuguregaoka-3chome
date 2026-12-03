// C1 の部品のテストの準備（YGO-131、.ai/environment.md §4.1 の 6）。vitest.config.ts の client の project の
// setupFiles から、test/setup.ts のあとに読む。globals を使わないので Testing Library の自動の片付けが効かず、
// テストごとに描いた部品をここで外す。
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  cleanup();
});
