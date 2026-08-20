/**
 * このファイルは何をするファイルか:
 * タスクデータが変更された(作成/更新/状態切替/削除)ことを、Electron main
 * プロセス内の他の場所(ipc.ts)へ知らせるための小さなイベント発行元です。
 *
 * このファイルの中でやっていること:
 * - `taskEvents`: Node.js標準のEventEmitterを1つだけエクスポートする
 * - `TaskService`がミューテーション成功後に`taskEvents.emit('changed')`を呼び、
 *   `ipc.ts`がそれを購読して全ウィンドウへIPC pushする(HTTPポーリングの代わり)
 */

import { EventEmitter } from 'node:events'

export const taskEvents = new EventEmitter()

/** 内蔵バックエンド(Fastify)の起動/停止をipc.tsへ知らせるためのイベント発行元 */
export const backendStatusEvents = new EventEmitter()
export type BackendStatus = 'ok' | 'down'
