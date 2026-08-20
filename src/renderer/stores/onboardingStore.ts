/**
 * このファイルは何をするファイルか:
 * 「初回起動チュートリアルをもう見たかどうか」を、localStorageへ永続化して
 * 覚えておくためのZustandストアです。
 *
 * このファイルの中でやっていること:
 * - `hasSeenOnboarding`: チュートリアルを最後まで見た/スキップしたら`true`になる
 * - `markOnboardingSeen`: 完了・スキップ時に呼ぶ
 * - `resetOnboarding`: 設定画面の「チュートリアルをもう一度見る」から呼ぶ
 * - `persist`ミドルウェアでlocalStorageに保存し、次回起動時も状態を覚えている
 */

import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface OnboardingState {
  hasSeenOnboarding: boolean
  markOnboardingSeen: () => void
  resetOnboarding: () => void
}

export const useOnboardingStore = create<OnboardingState>()(
  persist(
    (set) => ({
      hasSeenOnboarding: false,
      markOnboardingSeen: () => set({ hasSeenOnboarding: true }),
      resetOnboarding: () => set({ hasSeenOnboarding: false })
    }),
    { name: 'mogulis-onboarding' }
  )
)
