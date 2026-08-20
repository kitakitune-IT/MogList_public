/**
 * このファイルは何をするファイルか:
 * メインウィンドウ左側のサイドバー(ナビゲーションメニュー)を表示するコンポーネントです。
 * デザインモックアップ(all_task.png / today_task.png)に合わせ、
 * 「今日/すべて/完了/期限切れ」の4つのフィルタをサイドバー自体で選ぶ構成にしています。
 *
 * このファイルの中でやっていること:
 * - ロゴ画像を表示する(開いている時のみ)
 * - 4つのフィルタ項目それぞれの件数を`useTasks`で取得し、右側にバッジ表示する
 *   (今日/完了/期限切れは`pageSize: 1`で取得しても`total`に全件数が入るため軽量に取れる。
 *   「すべて」だけは完了・期限切れを含まない件数にする必要があるため、多めに取得してから
 *   `getTaskDisplayStatus`で絞り込んだ件数を数える)
 * - 現在`/tasks`画面でどのフィルタが選ばれているか(URLの`?filter=`)を見て、
 *   該当する項目だけ塗りつぶし表示にする
 * - サイドバーの開閉(幅を広げる/狭める)をZustandストアで管理し、ボタンで切り替える
 * - 「設定」からGemini APIキー設定画面へ移動する
 * - フィルタ一覧のすぐ下に、デザインモックアップ通りミニカレンダー(`TaskCalendar`)を埋め込む
 *   (開いている時のみ。閉じている時は幅が足りないため表示しない)
 */

import { PanelLeftClose, PanelLeftOpen, Settings } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import type { TaskFilterKey } from '@shared/types/api'
import logo from '@renderer/assets/logo.png'
import { TaskCalendar } from '@renderer/components/task/TaskCalendar'
import { useTasks } from '@renderer/hooks/useTasks'
import { getTaskDisplayStatus } from '@renderer/lib/taskStatus'
import { useSidebarStore } from '@renderer/stores/sidebarStore'

// サイドバーに表示するフィルタ項目の一覧(この並び順で表示される)
const FILTER_ITEMS: { key: TaskFilterKey; label: string }[] = [
  { key: 'today', label: '今日' },
  { key: 'all', label: '未完了' },
  { key: 'completed', label: '完了' },
  { key: 'overdue', label: '期限切れ' }
]

export function Sidebar(): JSX.Element {
  const { isOpen, toggle } = useSidebarStore()
  const location = useLocation()
  const [searchParams] = useSearchParams()

  // /tasks画面にいる時だけ、現在選択中のフィルタを判定する(それ以外の画面では何も選択されていない扱い)
  const activeFilter = location.pathname === '/tasks' ? (searchParams.get('filter') ?? 'all') : null

  // 今日/完了/期限切れは、1件だけ取得すればtotalに全体件数が入る
  const todayCount = useTasks({ filter: 'today', pageSize: 1 }).data?.total
  const completedCount = useTasks({ filter: 'completed', pageSize: 1 }).data?.total
  const overdueCount = useTasks({ filter: 'overdue', pageSize: 1 }).data?.total
  // 「すべて」は完了・期限切れを含まないため、多めに取得してから絞り込んだ件数を数える
  const allTasksData = useTasks({ filter: 'all', pageSize: 200 }).data
  const allCount = allTasksData?.tasks.filter((task) => getTaskDisplayStatus(task) === 'incomplete').length

  const countByFilter: Record<TaskFilterKey, number | undefined> = {
    today: todayCount,
    all: allCount,
    incomplete: undefined,
    completed: completedCount,
    overdue: overdueCount,
    dueSoon: undefined,
    thisWeek: undefined
  }

  return (
    <aside
      className={`flex h-full flex-col bg-[#F3E3C7] transition-all ${isOpen ? 'w-64' : 'w-16'}`}
    >
      <div className="flex items-center justify-between px-5 py-5">
        {/* 開いている時だけロゴを表示する(閉じている時はアイコンのみ) */}
        {isOpen && (
          <Link to="/tasks">
            <img src={logo} alt="MogList" className="h-7 w-auto" />
          </Link>
        )}
        <button
          type="button"
          onClick={toggle}
          className="rounded-lg p-1.5 text-text-base transition hover:bg-black/5"
          aria-label="サイドバー切り替え"
        >
          {isOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
        </button>
      </div>

      <nav>
        {FILTER_ITEMS.map(({ key, label }) => {
          const isActive = activeFilter === key
          const count = countByFilter[key] ?? 0
          return (
            <Link
              key={key}
              to={`/tasks?filter=${key}`}
              aria-label={`${label} ${count}`}
              data-onboarding-id={`sidebar-filter-${key}`}
              className={`mx-2 mb-1 flex items-center justify-between rounded-xl px-4 py-3.5 text-base font-medium transition ${
                isActive ? 'bg-[#6B4023] text-white' : 'text-text-base hover:bg-black/5'
              }`}
            >
              {isOpen ? (
                <>
                  <span>{label}</span>
                  <span className={`font-semibold ${isActive ? 'text-warning' : 'text-text-base'}`}>
                    {count}
                  </span>
                </>
              ) : (
                <span className="mx-auto">{count}</span>
              )}
            </Link>
          )
        })}
      </nav>

      {isOpen && (
        <div data-onboarding-id="sidebar-calendar">
          <TaskCalendar />
        </div>
      )}

      <div className="flex-1" />

      <div className="px-2 py-4">
        <Link
          to="/settings"
          data-onboarding-id="sidebar-settings"
          className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
            location.pathname === '/settings' ? 'bg-primary text-white' : 'text-text-base hover:bg-black/5'
          }`}
        >
          <Settings className="h-5 w-5 shrink-0" />
          {isOpen && <span>設定</span>}
        </Link>
      </div>
    </aside>
  )
}
