/**
 * このファイルは何をするファイルか:
 * メインウィンドウの「共通レイアウト(骨組み)」を定義するコンポーネントです。
 * サイドバー・本文エリアの2領域を組み合わせています。
 *
 * このファイルの中でやっていること:
 * - 画面全体を「左にサイドバー、右に本文」という配置にする
 * - `children`(各画面の中身)を本文エリアに差し込む
 * - デザインモックアップにはヘッダーバー(トップバー)が存在しないため、
 *   以前あった`TopBar`(モックモード/API接続状態バッジ)はここでは表示しない
 */

import type { ReactNode } from 'react'
import { TaskRecoveryBanner } from '@renderer/components/feedback/TaskRecoveryBanner'
import { useHealth } from '@renderer/hooks/useHealth'
import { Sidebar } from './Sidebar'

export function AppShell({ children }: { children: ReactNode }): JSX.Element {
  const health = useHealth()

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-text-base">
      {/* 左側の固定サイドバー(フィルタ切り替え・設定への導線) */}
      <Sidebar />
      {/* 各画面(課題一覧・詳細等)の中身が表示される本文エリア */}
      <main className="flex-1 overflow-y-auto p-8">
        <TaskRecoveryBanner recoveries={health.data?.storageRecoveries ?? []} />
        {children}
      </main>
    </div>
  )
}
