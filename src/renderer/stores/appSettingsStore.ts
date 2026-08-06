/**
 * このファイルは何をするファイルか:
 * アプリ全体の簡易的な設定値をZustandで管理するストアです。
 * APIキー以外の簡易設定として、今のところ通知のON/OFFのみを保持します。
 *
 * このファイルの中でやっていること:
 * - `notificationsEnabled`: 通知を有効にするかどうかのフラグ(既定は有効)
 * - `setNotificationsEnabled`: フラグを変更する
 */

import { create } from 'zustand'

interface AppSettingsState {
  notificationsEnabled: boolean
  setNotificationsEnabled: (enabled: boolean) => void
}

/** Minimal non-secret app-wide settings. Secrets must never be stored here. */
// APIキーなどの秘密情報はこのRendererストアへ保存しないこと。
export const useAppSettingsStore = create<AppSettingsState>((set) => ({
  notificationsEnabled: true,
  setNotificationsEnabled: (notificationsEnabled) => set({ notificationsEnabled })
}))
