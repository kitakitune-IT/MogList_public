/**
 * このファイルは何をするファイルか:
 * マスコット(もぐた)の「見た目の状態」と「メニューが開いているかどうか」を
 * Zustandで管理するストアです。マスコットウィンドウのReactアプリだけで使われます。
 *
 * このファイルの中でやっていること:
 * - `MascotState`: idle(通常)/drag-over(ドラッグされている)/capturing(スクショの
 *   範囲選択待ち)/eating(食べている)/thinking(実際にAI解析が処理中)/success(成功)/
 *   error(失敗)の7状態を表す型
 * - `useMascotStore`: 現在の状態・メニュー開閉フラグ・自動おしゃべり設定と、
 *   それらを変更する関数を提供する
 * - 自動おしゃべり設定だけをlocalStorageへ永続化し、再起動後も維持する
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type MascotState =
  | 'idle'
  | 'drag-over'
  | 'capturing'
  | 'eating'
  | 'thinking'
  | 'success'
  | 'error'

interface MascotStoreState {
  state: MascotState
  menuOpen: boolean
  chatterEnabled: boolean
  setState: (state: MascotState) => void
  setMenuOpen: (open: boolean) => void
  toggleMenu: () => void
  toggleChatter: () => void
}

/** Local to the mascot window renderer — not shared with the main window process. */
// (日本語訳: マスコットウィンドウのレンダラー内だけで使われる。メインウィンドウの
//  プロセスとは共有されない(別々のウィンドウ=別々のJS実行環境のため))
export const useMascotStore = create<MascotStoreState>()(
  persist(
    (set) => ({
      state: 'idle',
      menuOpen: false,
      // 保存値がない既存ユーザーは、従来どおり自動おしゃべりを有効にする
      chatterEnabled: true,
      setState: (state) => set({ state }),
      setMenuOpen: (menuOpen) => set({ menuOpen }),
      toggleMenu: () => set((prev) => ({ menuOpen: !prev.menuOpen })),
      toggleChatter: () => set((prev) => ({ chatterEnabled: !prev.chatterEnabled }))
    }),
    {
      name: 'mogulis-mascot-preferences',
      // 一時的な表情やメニュー開閉状態は再起動後へ持ち越さない
      partialize: (store) => ({ chatterEnabled: store.chatterEnabled })
    }
  )
)
