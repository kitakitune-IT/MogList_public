/**
 * このファイルは何をするファイルか:
 * アプリ全体(メインプロセス・レンダラーの両方)で使い回す「定数」をまとめたファイルです。
 * マジックナンバー(意味のわからない数値)をあちこちに書かず、ここに集約しています。
 *
 * このファイルの中でやっていること:
 * - 対応している画像形式(MIMEタイプ・拡張子)の一覧
 * - 画像の最大サイズ(10MB)
 * - 締切時刻が未検出の場合に使うデフォルト時刻(23:59)
 * - Electron内蔵バックエンドの待受先とAPIベースURL
 * - マスコットウィンドウ・マスコットキャラクター自体のサイズ
 */

// Electron Main内で起動するローカルHTTPバックエンドの接続先
export const BACKEND_HOST = '127.0.0.1'
export const DEFAULT_BACKEND_PORT = 3000
export const BACKEND_API_PREFIX = '/api/v1'

export interface RuntimeApiConfig {
  host: string
  port: number
  apiPrefix: string
  baseUrl: string
}

/** Builds the one runtime API address shared by Main and every Renderer window. */
export function createRuntimeApiConfig(port: number): RuntimeApiConfig {
  return {
    host: BACKEND_HOST,
    port,
    apiPrefix: BACKEND_API_PREFIX,
    baseUrl: `http://${BACKEND_HOST}:${port}${BACKEND_API_PREFIX}`
  }
}

// アップロードを許可する画像のMIMEタイプ一覧(バリデーションで使用)
export const ACCEPTED_IMAGE_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp'
] as const

// アップロードを許可する画像の拡張子一覧
export const ACCEPTED_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'] as const

// 画像ファイルの最大サイズ(10メガバイト)
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024 // 10MB

// 締切の「時刻」がOCRで検出できなかった時に使うデフォルト値
export const DEFAULT_DEADLINE_TIME = '23:59'

/**
 * The mascot character itself renders at 180x180 (see MASCOT_CHARACTER_SIZE
 * below), anchored to the bottom-right of this window. The window is taller
 * than the character so the click-menu popup and speech bubble — which
 * render above the character — have room; without it they'd be clipped by
 * the window's own top edge (Electron windows don't grow to fit overflow).
 * The popup menu now has 6 rows
 * (スクショ/テキスト/PDF/タスク確認/おしゃべり切替/しまう), so the height is
 * 504px to keep the existing row sizing without clipping.
 * (日本語訳: マスコットキャラクター自体は180x180で表示され(下のMASCOT_CHARACTER_SIZE参照)、
 *  このウィンドウの右下に固定表示される。ウィンドウをキャラクターより高くしているのは、
 *  クリックメニューや吹き出しがキャラクターの「上」に表示されるための余白を確保するため。
 *  余白が無いと、Electronのウィンドウは中身がはみ出しても自動で大きくならないため、
 *  ウィンドウの上端で見切れてしまう。ポップアップメニューが6項目
 *  (スクショ/テキスト/PDF/タスク確認/おしゃべり切替/しまう)になったため、高さを504pxに拡大した)
 */
export const MASCOT_WINDOW_SIZE = { width: 200, height: 504 } as const

// マスコットキャラクター本体の表示サイズ
export const MASCOT_CHARACTER_SIZE = { width: 180, height: 180 } as const

/**
 * タスク状況(tier)。main(ウィンドウサイズ決定)とrenderer(表情・吹き出し)の
 * 両方で使うため、共有定数側に定義する。
 */
export type MascotTaskTier = 'task0' | 'task1to3' | 'task4plus' | 'overdue'

/**
 * タスク量に応じて、もぐたウィンドウ/キャラクターを何倍のサイズで表示するか。
 * MASCOT_WINDOW_SIZE / MASCOT_CHARACTER_SIZE を基準(1.0)とした倍率。
 */
export const MASCOT_TIER_SIZE_SCALE: Record<MascotTaskTier, number> = {
  task0: 1.0,
  task1to3: 1.08,
  task4plus: 1.18,
  overdue: 1.18
}
