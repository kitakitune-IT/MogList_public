/**
 * このファイルは何をするファイルか:
 * Electronのpreload(electron/preload/index.ts)が公開するAPIの「型定義」をまとめたファイルです。
 * ここで定義した型を、main(処理の実装)・preload(公開)・renderer(利用)の
 * 3箇所すべてでimportして使うことで、関数名や引数のズレを防いでいます。
 *
 * Type-safe contract for the API exposed from the Electron preload script
 * to the renderer via `contextBridge`. Keep main/preload/renderer in sync
 * with this single definition.
 * (日本語訳: preloadがcontextBridge経由でrendererに公開するAPIの型安全な契約。
 *  main/preload/rendererの3つをこの1つの定義に合わせておくこと)
 *
 * このファイルの中でやっていること:
 * - `MoguLisDesktopAPI`: window.mogulis として公開される関数一覧の型
 * - `OverlayBridgeAPI`: 範囲選択オーバーレイ専用のwindow.mogulisOverlayの型
 * - `declare global` で、TypeScript上で `window.mogulis` にアクセスできるようにする
 */

import type { MascotTaskTier, RuntimeApiConfig } from '@shared/constants'

// スクリーンショット撮影結果(保存先ファイルパスとURL)の型
export interface ScreenCaptureResult {
  /** file:// URL of the captured (and cropped) PNG image */
  fileUrl: string
  /** Absolute filesystem path of the captured PNG image */
  filePath: string
}

/**
 * A screenshot or dropped image handed off from the mascot window to the
 * main window. The main window reads `filePath` back via `readFile` (not
 * `fetch(fileUrl)` — Chromium blocks file:// fetches from an http://
 * origin, which is what the renderer runs under in dev) into a `File` and
 * runs the analysis flow — this keeps all TanStack Query / routing state
 * in a single renderer.
 * (日本語訳: マスコットウィンドウからメインウィンドウへ引き渡される、
 *  スクリーンショットまたはドロップされた画像の情報。メインウィンドウは
 *  `fetch(fileUrl)`ではなく`readFile`(IPC経由)でfilePathの中身を読み込んで
 *  Fileオブジェクトを作る。これはChromiumがhttp://で動くdevサーバー上の
 *  ページからfile://を直接fetchできない制約があるため。こうすることで
 *  TanStack QueryやルーティングのすべてのState管理をメインウィンドウ1つに
 *  まとめられる)
 */
export interface PendingImagePayload {
  fileUrl: string
  filePath: string
  fileName: string
  mimeType: string
}

// window.mogulis として公開される関数一覧の型定義
export interface MoguLisDesktopAPI {
  /** Returns the API address selected by Main before the backend started listening. */
  getRuntimeApiConfig(): Promise<RuntimeApiConfig>
  /** Shows the main window, keeping whatever route it was last on. */
  // (メインウィンドウを、直前のルートのまま表示する)
  openMainWindow(): Promise<void>
  /** Shows the main window and navigates it to the given route (e.g. "/tasks"). */
  // (メインウィンドウを表示し、指定したルートへ移動させる)
  openMainWindowAtRoute(route: string): Promise<void>
  /** Shows the main window and hands off an already-captured image (see captureScreenRegion). */
  // (メインウィンドウを表示し、既に撮影済みのスクリーンショット画像を渡す)
  openMainWindowWithCapturedImage(input: { filePath: string; fileUrl: string }): Promise<void>
  /** Shows the main window and hands off raw image bytes (e.g. from a drag & drop). */
  // (メインウィンドウを表示し、ドラッグ&ドロップ等で得た画像の生バイト列を渡す)
  openMainWindowWithImageData(input: { name: string; type: string; data: ArrayBuffer }): Promise<void>
  /** Subscribes to route-navigation requests sent to the main window. Returns an unsubscribe fn. */
  // (メインウィンドウ宛の画面遷移リクエストを購読する。戻り値の関数で購読解除できる)
  onNavigate(callback: (route: string) => void): () => void
  /** Subscribes to pending-image handoffs sent to the main window. Returns an unsubscribe fn. */
  // (メインウィンドウ宛の「この画像を解析して」通知を購読する。戻り値の関数で購読解除できる)
  onPendingImage(callback: (payload: PendingImagePayload) => void): () => void
  /** Reads a local file's raw bytes — used to load a PendingImagePayload's filePath into a File. */
  // (ローカルファイルの中身をバイト列として読み込む。filePathからFileを作る時に使う)
  readFile(filePath: string): Promise<ArrayBuffer>
  hideMascotWindow(): Promise<void>
  showMascotWindow(): Promise<void>
  getMascotPosition(): Promise<{ x: number; y: number }>
  moveMascotWindow(position: { x: number; y: number }): Promise<void>
  showNotification(input: { title: string; body: string }): Promise<void>
  getAppVersion(): Promise<string>
  /**
   * Opens a full-screen overlay for region selection, captures the
   * selected region, and returns the resulting image. Resolves to
   * `null` if the user cancels the selection.
   * (日本語訳: 全画面の範囲選択オーバーレイを開き、選ばれた範囲を撮影して
   *  画像情報を返す。キャンセルされた場合はnullを返す)
   */
  captureScreenRegion(): Promise<ScreenCaptureResult | null>
  /**
   * Shows a small always-on-top preview window near the mascot, holding a
   * just-captured screenshot until the user drags it onto もぐた themselves.
   * (日本語訳: 撮影直後のスクリーンショットを、ユーザー自身がもぐたへドラッグする
   *  まで保持しておく、もぐたの近くに表示される小さな常時最前面ウィンドウを開く)
   */
  showScreenshotPreview(filePath: string): Promise<void>
  /** Closes the screenshot preview window opened by showScreenshotPreview. */
  // (showScreenshotPreviewで開いたプレビューウィンドウを閉じる)
  closeScreenshotPreview(): Promise<void>
  /** Returns the screenshot preview window's current position (drag origin). */
  // (プレビューウィンドウの現在位置を返す。ドラッグ開始時の基準座標として使う)
  getScreenshotPreviewPosition(): Promise<{ x: number; y: number }>
  /**
   * Moves the screenshot preview window to follow the mouse during a drag.
   * (日本語訳: ドラッグ中、プレビューウィンドウをマウスに追従させて動かす)
   */
  moveScreenshotPreview(position: { x: number; y: number }): Promise<void>
  /**
   * Ends the drag (mouse released). If the preview window's current position
   * overlaps the mascot window, the image is handed off for analysis and
   * `{ dropped: true }` is returned; otherwise `{ dropped: false }` and the
   * preview stays where it was released.
   * (日本語訳: ドラッグを終える(マウスを離す)。プレビューウィンドウの現在位置が
   *  もぐたウィンドウと重なっていれば、画像を解析へ引き渡し`{dropped: true}`を返す。
   *  重なっていなければ`{dropped: false}`を返し、プレビューはその位置に残る)
   */
  endScreenshotPreviewDrag(filePath: string): Promise<{ dropped: boolean }>
  /**
   * Reports whether the preview window is currently being dragged, so the
   * mascot can react (switch to its hover face) while the screenshot is
   * being carried toward it.
   * (日本語訳: プレビューウィンドウが現在ドラッグ中かどうかを伝える。
   *  これにより、スクショがもぐたへ近づいている間、もぐたがホバー時の表情に
   *  反応できるようになる)
   */
  setScreenshotDragging(dragging: boolean): Promise<void>
  /** Subscribes to screenshot-preview drag state changes. Returns an unsubscribe fn. */
  // (プレビューのドラッグ状態の変化を購読する。戻り値の関数で購読解除できる)
  onScreenshotDragging(callback: (dragging: boolean) => void): () => void
  /**
   * Subscribes to the moment a dragged screenshot is successfully dropped
   * onto the mascot, so it can play the "eating" animation. Returns an
   * unsubscribe fn.
   * (日本語訳: ドラッグされたスクショがもぐたへ実際にドロップされた瞬間を購読し、
   *  「食べる」演出を再生できるようにする。戻り値の関数で購読解除できる)
   */
  onScreenshotEaten(callback: () => void): () => void
  /**
   * Sends a real lifecycle event from the main window (analysis finished,
   * analysis failed, task registered) to the mascot so its expression can
   * follow the actual progress instead of just the moment the file was
   * handed off.
   * (日本語訳: メインウィンドウから、実際のライフサイクルイベント
   *  (解析完了/解析失敗/タスク登録完了)をもぐたへ送る。これにより、もぐたの表情が
   *  「ファイルを渡した瞬間」だけでなく、本当の進行状況に追従できるようになる)
   */
  notifyMascotEvent(mascotEvent: MascotNotificationEvent): Promise<void>
  /** Subscribes to lifecycle events forwarded to the mascot window. Returns an unsubscribe fn. */
  // (もぐたウィンドウへ中継されたライフサイクルイベントを購読する。戻り値の関数で購読解除できる)
  onMascotEvent(callback: (mascotEvent: MascotNotificationEvent) => void): () => void
  /**
   * Subscribes to "task data changed somewhere" pushes from the main process
   * (fired right after any task create/update/delete/status-change is
   * persisted by the embedded backend). Replaces periodic HTTP polling.
   * (日本語訳: 内蔵バックエンドで課題データが作成/更新/削除/状態変更された直後に
   *  mainプロセスから届く通知を購読する。定期的なHTTPポーリングの代わりに使う)
   */
  onDataChanged(callback: () => void): () => void
  /**
   * Subscribes to the embedded backend's up/down status, pushed by the main
   * process right after it starts or stops listening. Replaces periodic
   * `GET /health` polling for connectivity display.
   * (日本語訳: 内蔵バックエンドがlisten開始/終了した直後にmainプロセスから届く
   *  稼働状態の通知を購読する。接続状態表示のための定期ポーリングの代わりに使う)
   */
  onBackendStatus(callback: (status: 'ok' | 'down') => void): () => void
  /** Resizes the mascot window (and repositions to keep it bottom-right anchored) for the given task tier. */
  // (タスクtierに応じてもぐたウィンドウの大きさを変える。右下アンカーを保つよう位置も再計算する)
  resizeMascotWindow(tier: MascotTaskTier): Promise<void>
  /** Opens a URL in the OS default browser (e.g. the tutorial's Gemini API key guide link). http(s) only. */
  // (OSの既定のブラウザで外部URLを開く。チュートリアルの案内リンク等。http(s)のみ許可)
  openExternal(url: string): Promise<void>
}

/** Real progress events the main window reports back to the mascot. */
// (日本語訳: メインウィンドウがもぐたへ報告する、実際の進行イベント)
export type MascotNotificationEvent =
  | 'analyzing-started'
  | 'analyzing-done'
  | 'analyzing-failed'
  | 'task-registered'
  | 'review-cancelled'
  | 'tasks-updated'

// 範囲選択で選ばれた矩形領域(左上座標+幅+高さ)の型
export interface OverlaySelectionRect {
  x: number
  y: number
  width: number
  height: number
}

/**
 * Exposed only inside the region-selection overlay window (`overlay.html`).
 * (日本語訳: 範囲選択オーバーレイウィンドウ(overlay.html)の中だけで使われる、
 *  window.mogulisOverlay の型定義)
 */
export interface OverlayBridgeAPI {
  confirmRegion(rect: OverlaySelectionRect): void
  cancelRegion(): void
}

// TypeScript上で `window.mogulis` / `window.mogulisOverlay` に型が付くようにする宣言
declare global {
  interface Window {
    mogulis: MoguLisDesktopAPI
    mogulisOverlay: OverlayBridgeAPI
  }
}
