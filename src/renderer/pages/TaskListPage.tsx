/**
 * このファイルは何をするファイルか:
 * 課題一覧画面(ルート `/tasks`)を表示するページコンポーネントです。
 * デザインモックアップ(all_task.png / today_task.png)に合わせ、
 * サイドバーで選んだフィルタ(URLの`?filter=`)に応じて表示内容と見出しを切り替えます。
 *
 * このファイルの中でやっていること:
 * - URLの`?filter=`から現在のフィルタを読み取り(無ければ`upcoming`)、`useTasks`に渡す
 * - フィルタごとに見出し文言を出し分ける(今日のタスク/未完了のタスク/完了したタスク/期限切れのタスク)
 * - 「未完了」(`upcoming`)は、完了・期限切れタスク専用のタブが別にあるため、
 *   未完了かつ期限内のタスクだけを表示する。絞り込みはバックエンド側で完結する
 * - 並び替え(締切が近い順など)は右上の小さなドロップダウンで選ぶ
 * - 右下に固定表示される「+」ボタンから、新規タスク登録画面(/tasks/new)へ移動する
 * - タスクが無い時は、もぐたのイラスト付きの空状態を表示する
 */

import { isSameDay, parseISO } from 'date-fns'
import { Filter, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import type { Task, TaskFilterKey, TaskSortKey } from '@shared/types/api'
import emptyMoguta from '@renderer/assets/illustrations/empty_moguta.png'
import { ErrorState } from '@renderer/components/feedback/ErrorState'
import { LoadingState } from '@renderer/components/feedback/LoadingState'
import { TaskList } from '@renderer/components/task/TaskList'
import { useTasks } from '@renderer/hooks/useTasks'
import { useCalendarSelectionStore } from '@renderer/stores/calendarSelectionStore'

const TITLE_BY_FILTER: Record<TaskFilterKey, string> = {
  today: '今日のタスク',
  all: 'すべてのタスク',
  upcoming: '未完了のタスク',
  incomplete: '未完了のタスク',
  completed: '完了したタスク',
  overdue: '期限切れのタスク',
  dueSoon: '24時間以内のタスク',
  thisWeek: '今週のタスク'
}

const EMPTY_LABEL_BY_FILTER: Record<TaskFilterKey, string> = {
  today: '今日のタスクはありません',
  all: 'タスクはありません',
  upcoming: '未完了のタスクはありません',
  incomplete: '未完了のタスクはありません',
  completed: '完了したタスクはありません',
  overdue: '期限切れのタスクはありません',
  dueSoon: '24時間以内のタスクはありません',
  thisWeek: '今週のタスクはありません'
}

const SORTS: { key: TaskSortKey; label: string }[] = [
  { key: 'deadlineAsc', label: '締切が近い順' },
  { key: 'createdAtDesc', label: '新しく登録した順' },
  { key: 'subject', label: '科目順' }
]

export function TaskListPage(): JSX.Element {
  const [searchParams] = useSearchParams()
  const filter = (searchParams.get('filter') as TaskFilterKey | null) ?? 'upcoming'
  const [sort, setSort] = useState<TaskSortKey>('deadlineAsc')
  const [sortMenuOpen, setSortMenuOpen] = useState(false)
  // サイドバーのミニカレンダーで選んだ日付(選択中はその日締切のタスクだけに絞り込む)
  const selectedDate = useCalendarSelectionStore((state) => state.selectedDate)
  const setSelectedDate = useCalendarSelectionStore((state) => state.setSelectedDate)

  // サイドバーで別のフィルタを選んだら、カレンダーの日付選択は解除する。
  // 解除しないと、選んだ日付との重なりが無い場合に、サイドバーの件数は1以上なのに
  // 一覧だけ空、という食い違って見える状態になってしまう
  useEffect(() => {
    setSelectedDate(null)
    // フィルタが切り替わった時だけ解除したいので、依存は`filter`のみにする
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  // 絞り込みはすべてバックエンド側で完結する(「未完了」は`upcoming`=未完了かつ期限内)。
  // 以前は`all`を200件だけ取得してクライアント側で絞り込んでいたため、
  // 件数が200件を超えると一部のタスクが表示されなくなっていた
  const { data, isLoading, isError, error, refetch } = useTasks({ filter, sort })
  const baseTasks: Task[] = data?.tasks ?? []
  // カレンダーで日付を選んでいる時は、その日が締切のタスクだけに絞り込む
  const tasks = selectedDate
    ? baseTasks.filter((task) => isSameDay(parseISO(task.deadline), selectedDate))
    : baseTasks

  // 右下に固定表示される「+」ボタンは、カード右上の削除/編集ボタンとちょうど
  // 同じ列に重なり、その位置に来たカードのボタンがクリックを奪われてしまう。
  // 追加ボタンぶんの余白を右下に確保して、重ならないようにする
  return (
    <div className="space-y-5 pb-24 pr-16">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold text-text-base">{TITLE_BY_FILTER[filter]}</h1>

        <div className="flex items-center gap-2">
          {/* 並び替えドロップダウン(モックの「日付順」ピルボタンに相当) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setSortMenuOpen((open) => !open)}
              className="flex items-center gap-1.5 rounded-full border border-primary/50 px-4 py-1.5 text-xs font-medium text-text-base transition hover:bg-primary/5"
            >
              <Filter className="h-3.5 w-3.5" />
              {SORTS.find((item) => item.key === sort)?.label}
            </button>
            {sortMenuOpen && (
              <div className="absolute right-0 z-10 mt-1 w-40 rounded-xl border border-secondary/40 bg-surface py-1 shadow-md">
                {SORTS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setSort(item.key)
                      setSortMenuOpen(false)
                    }}
                    className={`block w-full px-3 py-1.5 text-left text-xs transition hover:bg-background ${
                      item.key === sort ? 'font-semibold text-primary' : 'text-text-base'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {selectedDate && (
        <p className="text-xs text-muted">
          {selectedDate.getMonth() + 1}月{selectedDate.getDate()}日のタスクだけを表示中。
          <button type="button" onClick={() => setSelectedDate(null)} className="ml-1 underline">
            絞り込みを解除
          </button>
        </p>
      )}

      {isLoading && <LoadingState label="タスクを読み込み中…" />}
      {isError && <ErrorState error={error} onRetry={() => refetch()} />}

      {!isLoading && !isError && tasks.length === 0 && (
        <div className="flex flex-col items-center gap-4 pt-16 text-center">
          {/* カレンダーで日付を絞り込んでいる時は、それが原因で空になっていることを明示する
              (単に「タスクはありません」とだけ出ると、件数バッジと食い違って見えてしまう) */}
          <p className="text-base text-text-base">
            {selectedDate
              ? `${selectedDate.getMonth() + 1}月${selectedDate.getDate()}日が締切の${TITLE_BY_FILTER[filter]}はありません`
              : EMPTY_LABEL_BY_FILTER[filter]}
          </p>
          {selectedDate && (
            <button
              type="button"
              onClick={() => setSelectedDate(null)}
              className="text-sm text-primary underline"
            >
              日付の絞り込みを解除して表示
            </button>
          )}
          <img src={emptyMoguta} alt="もぐた" className="h-48 w-48 object-contain" />
        </div>
      )}

      {!isLoading && !isError && tasks.length > 0 && <TaskList tasks={tasks} />}

      {/* 右下固定の新規タスク追加ボタン */}
      <Link
        to="/tasks/new"
        aria-label="タスクを追加"
        data-onboarding-id="add-task-button"
        className="fixed bottom-8 right-8 flex h-14 w-14 items-center justify-center rounded-full bg-[#6B4023] text-white shadow-lg transition hover:opacity-90"
      >
        <Plus className="h-6 w-6" />
      </Link>
    </div>
  )
}
