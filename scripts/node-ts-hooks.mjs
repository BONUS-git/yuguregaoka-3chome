// 起動のコマンド（node --import でこのファイルを読む。environment.md §3.2）が Node.js の型の除去で src/*.ts を直接動かすための解決のフック（YGO-231）。
// src/ の import は `./x.js` と書くので、`./x.js` が見つからないときだけ `./x.ts` で解決し直す。依存は足さない [assumed]。
// 使い方: node --import ./scripts/node-ts-hooks.mjs src/server.ts
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context);
    } catch (e) {
      if (e?.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\/.*\.js$/.test(specifier)) {
        return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
      }
      throw e;
    }
  },
});
