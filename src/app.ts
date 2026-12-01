import Fastify, { type FastifyInstance } from 'fastify';
import { type Clock, systemClock } from './clock.js';

declare module 'fastify' {
  interface FastifyInstance {
    clock: Clock;
  }
}

export interface AppDeps {
  // 経路が今の時刻を読む時計（YGO-080）。省くと実時間の時計。テストでは偽の時計を渡す。
  clock?: Clock;
}

// web のアプリを組み立てる（ADR-0009）。経路は M1 の FR のチケットで 1 つずつ足す。
// 経路は時刻を request.server.clock.now() で読む（Date.now() を直に呼ばない）。
// テストは listen せず、inject と printRoutes で確かめる（ポートを開かない）。
export function buildApp(deps: AppDeps = {}): FastifyInstance {
  const app = Fastify({ logger: false });
  app.decorate('clock', deps.clock ?? systemClock);
  return app;
}
