/**
 * このファイルは何をするファイルか:
 * メインウィンドウ(課題一覧を表示するウィンドウ)の
 * Reactアプリ全体のルート(一番外側)のコンポーネントです。
 * ここで「どのURLパスにどの画面を表示するか」のルーティングを定義しています。
 *
 * このファイルの中でやっていること:
 * - QueryClientProvider: TanStack Query(サーバーデータ管理)をアプリ全体で使えるようにする
 * - ToastProvider: 画面右下に出す通知(トースト)をアプリ全体で使えるようにする
 * - HashRouter: URLの#以降でルーティングするReact Router(Electronのfile://環境でも安全に動く)
 * - NavigateListener / PendingImageListener: メインプロセスからの指示(画面遷移・画像受け渡し)
 *   を監視する、見た目を持たないコンポーネント
 * - Routes: 課題一覧・課題詳細・課題新規登録・解析・設定画面へのルートを定義する
 *   (デザインモックアップに合わせ、専用のダッシュボード画面は廃止し `/tasks` に一本化した)
 */

import { QueryClientProvider } from '@tanstack/react-query'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from '@renderer/components/app/AppShell'
import { ToastProvider } from '@renderer/components/feedback/ToastProvider'
import { AnalysisReview } from '@renderer/pages/AnalysisReview'
import { AnalysisSourceInputPage } from '@renderer/pages/AnalysisSourceInputPage'
import { AnalyzingPage } from '@renderer/pages/AnalyzingPage'
import { OnboardingPage } from '@renderer/pages/OnboardingPage'
import { SettingsPage } from '@renderer/pages/SettingsPage'
import { TaskCreatePage } from '@renderer/pages/TaskCreatePage'
import { TaskDetail } from '@renderer/pages/TaskDetail'
import { TaskListPage } from '@renderer/pages/TaskListPage'
import { NavigateListener } from './NavigateListener'
import { OnboardingRedirect } from './OnboardingRedirect'
import { PendingImageListener } from './PendingImageListener'
import { queryClient } from './queryClient'
import { RealtimeSyncListener } from './RealtimeSyncListener'

export function App(): JSX.Element {
  return (
    // アプリ全体でTanStack Query(サーバーデータのキャッシュ)を使えるようにする
    <QueryClientProvider client={queryClient}>
      {/* アプリ全体でトースト通知(showToast)を使えるようにする */}
      <ToastProvider>
        {/* URLの#以降でルーティングする(Electronでもファイルパスの問題が起きにくい) */}
        <HashRouter>
          {/* メインプロセスからの「このルートへ移動して」通知を監視する */}
          <NavigateListener />
          {/* メインプロセスからの「この画像を解析して」通知を監視する */}
          <PendingImageListener />
          {/* メインプロセスからのリアルタイムpush(課題変更・バックエンド状態)を監視する */}
          <RealtimeSyncListener />
          {/* 初回起動時、まだチュートリアルを見ていなければ自動で/onboardingへ移動する */}
          <OnboardingRedirect />
          {/* サイドバー+トップバー+本文、という共通レイアウト */}
          <AppShell>
            <Routes>
              <Route path="/" element={<Navigate to="/tasks?filter=upcoming" replace />} />
              <Route path="/onboarding" element={<OnboardingPage />} />
              <Route path="/tasks" element={<TaskListPage />} />
              <Route path="/tasks/new" element={<TaskCreatePage />} />
              <Route path="/tasks/:taskId" element={<TaskDetail />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/analyze/text" element={<AnalysisSourceInputPage kind="text" />} />
              <Route path="/analyze/pdf" element={<AnalysisSourceInputPage kind="pdf" />} />
              <Route path="/analyzing" element={<AnalyzingPage />} />
              <Route path="/review/:analysisId" element={<AnalysisReview />} />
            </Routes>
          </AppShell>
        </HashRouter>
      </ToastProvider>
    </QueryClientProvider>
  )
}
