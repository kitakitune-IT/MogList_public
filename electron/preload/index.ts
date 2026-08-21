/**
 * このファイルは何をするファイルか:
 * Electronの「preloadスクリプト」です。メインプロセス(Node.js側)と
 * レンダラープロセス(React/ブラウザ側)の橋渡し役を担います。
 * `contextIsolation: true` の設定によりレンダラーはNode.jsの機能を直接使えないため、
 * ここで安全な関数だけを `window.mogulis` として公開し、React側から
 * `window.mogulis.openMainWindow()` のように呼び出せるようにします。
 *
 * このファイルの中でやっていること:
 * - `ipc.ts` で登録された各IPCチャンネルを、使いやすい関数の形に包んで公開する
 * - メインプロセスからの一方的な通知(ナビゲーション指示・画像受け渡し)を
 *   購読(subscribe)できる `onNavigate` / `onPendingImage` を用意する
 * - 範囲選択オーバーレイ専用の `window.mogulisOverlay` も同様に公開する
 */

import { contextBridge, ipcRenderer } from 'electron'
import type {
  MascotNotificationEvent,
  MoguLisDesktopAPI,
  OverlayBridgeAPI,
  OverlaySelectionRect,
  PendingImagePayload
} from '@shared/types/electron'
import type { RuntimeApiConfig } from '@shared/constants'

// メインウィンドウ・マスコットウィンドウの両方から使われる、通常の機能一式
const api: MoguLisDesktopAPI = {
  getRuntimeApiConfig: () =>
    ipcRenderer.invoke('mogulis:get-runtime-api-config') as Promise<RuntimeApiConfig>,
  // メインウィンドウを(今のルートのまま)開く
  openMainWindow: () => ipcRenderer.invoke('mogulis:open-main-window'),
  // メインウィンドウを開いて、指定したルート("/tasks"等)へ移動させる
  openMainWindowAtRoute: (route) =>
    ipcRenderer.invoke('mogulis:open-main-window-at-route', route),
  // 既にファイル化されたスクリーンショット画像をメインウィンドウへ渡す
  openMainWindowWithCapturedImage: (input) =>
    ipcRenderer.invoke('mogulis:open-main-window-with-captured-image', input),
  // ドラッグ&ドロップされた画像データ(バイト列)をメインウィンドウへ渡す
  openMainWindowWithImageData: (input) =>
    ipcRenderer.invoke('mogulis:open-main-window-with-image-data', input),
  // メインプロセスから「このルートへ移動して」という指示を受け取るための購読関数。
  // 戻り値の関数を呼ぶと購読を解除できる(Reactのクリーンアップ処理で使う)
  onNavigate: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, route: string): void => callback(route)
    ipcRenderer.on('mogulis:navigate', listener)
    return () => ipcRenderer.removeListener('mogulis:navigate', listener)
  },
  // メインプロセスから「この画像を解析して」という通知を受け取るための購読関数
  onPendingImage: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: PendingImagePayload): void =>
      callback(payload)
    ipcRenderer.on('mogulis:pending-image', listener)
    return () => ipcRenderer.removeListener('mogulis:pending-image', listener)
  },
  // 指定したパスのファイルをバイト列として読み込む(fetch(file://...)が使えない対策)
  readFile: (filePath) => ipcRenderer.invoke('mogulis:read-file', filePath),
  hideMascotWindow: () => ipcRenderer.invoke('mogulis:hide-mascot-window'),
  showMascotWindow: () => ipcRenderer.invoke('mogulis:show-mascot-window'),
  getMascotPosition: () => ipcRenderer.invoke('mogulis:get-mascot-position'),
  moveMascotWindow: (position) => ipcRenderer.invoke('mogulis:move-mascot-window', position),
  showNotification: (input) => ipcRenderer.invoke('mogulis:show-notification', input),
  getAppVersion: () => ipcRenderer.invoke('mogulis:get-app-version'),
  // 画面の範囲選択スクリーンショットを実行する
  captureScreenRegion: () => ipcRenderer.invoke('mogulis:capture-screen-region'),
  // 撮影したスクリーンショットを、もぐたの近くにプレビューウィンドウとして表示する
  showScreenshotPreview: (filePath) => ipcRenderer.invoke('mogulis:show-screenshot-preview', filePath),
  // プレビューウィンドウを閉じる
  closeScreenshotPreview: () => ipcRenderer.invoke('mogulis:close-screenshot-preview'),
  // プレビューウィンドウの現在位置を取得する(ドラッグ開始時の基準座標として使う)
  getScreenshotPreviewPosition: () => ipcRenderer.invoke('mogulis:get-screenshot-preview-position'),
  // プレビューウィンドウをマウスに追従させて動かす
  moveScreenshotPreview: (position) => ipcRenderer.invoke('mogulis:move-screenshot-preview', position),
  // ドラッグを終える(マウスを離す)。もぐたと重なっていれば解析へ回す
  endScreenshotPreviewDrag: (filePath) =>
    ipcRenderer.invoke('mogulis:end-screenshot-preview-drag', filePath),
  // プレビューウィンドウのドラッグ状態をもぐたへ伝える
  setScreenshotDragging: (dragging) => ipcRenderer.invoke('mogulis:set-screenshot-dragging', dragging),
  // もぐた側で、プレビューのドラッグ状態の変化を購読する
  onScreenshotDragging: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, dragging: boolean): void => callback(dragging)
    ipcRenderer.on('mogulis:screenshot-dragging', listener)
    return () => ipcRenderer.removeListener('mogulis:screenshot-dragging', listener)
  },
  // プレビューがもぐたへドロップされ、食べる演出を再生すべきタイミングを購読する
  onScreenshotEaten: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('mogulis:screenshot-eaten', listener)
    return () => ipcRenderer.removeListener('mogulis:screenshot-eaten', listener)
  },
  // メインウィンドウの実際の進行状況(解析完了/失敗、タスク登録完了)をもぐたへ伝える
  notifyMascotEvent: (mascotEvent) => ipcRenderer.invoke('mogulis:notify-mascot-event', mascotEvent),
  // もぐた側で、中継された進行状況イベントを購読する
  onMascotEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, mascotEvent: MascotNotificationEvent): void =>
      callback(mascotEvent)
    ipcRenderer.on('mogulis:mascot-event', listener)
    return () => ipcRenderer.removeListener('mogulis:mascot-event', listener)
  },
  // 課題データがどこかで変更された直後の通知を購読する(ポーリングの代わり)
  onDataChanged: (callback) => {
    const listener = (): void => callback()
    ipcRenderer.on('mogulis:data-changed', listener)
    return () => ipcRenderer.removeListener('mogulis:data-changed', listener)
  },
  // 内蔵バックエンドの稼働状態の変化を購読する(ポーリングの代わり)
  onBackendStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: 'ok' | 'down'): void => callback(status)
    ipcRenderer.on('mogulis:backend-status', listener)
    return () => ipcRenderer.removeListener('mogulis:backend-status', listener)
  },
  // タスクtierに応じてもぐたウィンドウの大きさを変える
  resizeMascotWindow: (tier) => ipcRenderer.invoke('mogulis:resize-mascot-window', tier),
  // OSの既定のブラウザで外部URLを開く
  openExternal: (url) => ipcRenderer.invoke('mogulis:open-external', url)
}

// 範囲選択オーバーレイウィンドウ専用の、小さな機能セット
const overlayApi: OverlayBridgeAPI = {
  // ユーザーが選んだ範囲(矩形)をメインプロセスへ送る
  confirmRegion: (rect: OverlaySelectionRect) => ipcRenderer.send('overlay:region-confirmed', rect),
  // 範囲選択をキャンセルしたことをメインプロセスへ送る
  cancelRegion: () => ipcRenderer.send('overlay:region-cancelled')
}

// contextBridgeを使って、上で作った関数群を安全にレンダラーのwindowオブジェクトへ公開する。
// これにより、React側のコードは `window.mogulis.xxx()` のように呼び出せる。
contextBridge.exposeInMainWorld('mogulis', api)
contextBridge.exposeInMainWorld('mogulisOverlay', overlayApi)
