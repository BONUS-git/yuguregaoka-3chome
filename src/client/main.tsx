// 画面を描くスクリプトの入口（YGO-169、G-109）。index.html が `<script type="module">` で読み、#root に描く。
// テストからは読まない（読むと描いてしまう。部品は ClientRoot.tsx と各画面を読む）。
// StrictMode は使わない [assumed]: 開発のときに画面の取得が 2 回走り、MC-001〜MC-003 の観察を乱すため。
import { createRoot } from 'react-dom/client';
import { ClientRoot } from './ClientRoot.js';

const root = document.getElementById('root');
if (root === null) throw new Error('index.html に #root がない');
createRoot(root).render(<ClientRoot />);
