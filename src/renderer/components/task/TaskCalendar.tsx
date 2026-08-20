/**
 * このファイルは何をするファイルか:
 * サイドバー(Sidebar.tsx)のフィルタ一覧の下に埋め込む、小さな月表示カレンダーです。
 * デザインモックアップ(today_task.png / all_task.png)のサイドバー下部にある
 * カレンダーと同じ位置に配置しつつ、週の始まりは月曜(左)〜日曜(右)にしています
 * (課題一覧の「今週」フィルタ・バックエンドの`thisWeek`判定と同じ週区切り)。
 *
 * このファイルの中でやっていること:
 * - `useTasks({ filter: 'incomplete', pageSize: 200 })` で未完了の課題だけを取得し、
 *   締切日(ローカル日付)ごとにグルーピングする(完了済みの課題は対応不要なので、
 *   ドット表示の対象に含めない)
 * - 当月のカレンダーグリッド(月曜始まり〜日曜終わり、前後の月の余白日も含む)を描画する
 * - 締切があるセルには小さなドットを付け、ホバー(title属性)でタスク名一覧を表示する
 * - セルをクリックすると、共有ストア(calendarSelectionStore)の選択日付を切り替える
 */

import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isToday,
  parseISO,
  startOfMonth,
  startOfWeek,
  subMonths
} from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { Task } from '@shared/types/api'
import { useTasks } from '@renderer/hooks/useTasks'
import { useCalendarSelectionStore } from '@renderer/stores/calendarSelectionStore'

const WEEKDAY_LABELS = ['月', '火', '水', '木', '金', '土', '日']

export function TaskCalendar(): JSX.Element {
  const [monthCursor, setMonthCursor] = useState(() => new Date())
  const selectedDate = useCalendarSelectionStore((state) => state.selectedDate)
  const setSelectedDate = useCalendarSelectionStore((state) => state.setSelectedDate)

  // 完了済みは対応不要なので除外し、未完了の課題だけをドット表示の対象にする
  const { data } = useTasks({ filter: 'incomplete', pageSize: 200 })
  const tasks: Task[] = data?.tasks ?? []

  // 締切日(ローカル日付のキー)ごとにタスクをグルーピングする
  const tasksByDateKey = useMemo(() => {
    const map = new Map<string, Task[]>()
    for (const task of tasks) {
      const deadline = parseISO(task.deadline)
      const key = format(deadline, 'yyyy-MM-dd')
      const existing = map.get(key)
      if (existing) existing.push(task)
      else map.set(key, [task])
    }
    return map
  }, [tasks])

  const gridStart = startOfWeek(startOfMonth(monthCursor), { weekStartsOn: 1 })
  const gridEnd = endOfWeek(endOfMonth(monthCursor), { weekStartsOn: 1 })
  const days = eachDayOfInterval({ start: gridStart, end: gridEnd })

  return (
    <div className="px-4 py-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-text-base">{format(monthCursor, 'yyyy年 M月')}</p>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setMonthCursor((current) => subMonths(current, 1))}
            aria-label="前の月"
            className="rounded p-0.5 text-text-base transition hover:bg-black/5"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMonthCursor((current) => addMonths(current, 1))}
            aria-label="次の月"
            className="rounded p-0.5 text-text-base transition hover:bg-black/5"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 text-center text-[10px] text-muted">
        {WEEKDAY_LABELS.map((label) => (
          <div key={label} className="py-0.5">
            {label}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((day) => {
          const key = format(day, 'yyyy-MM-dd')
          const dayTasks = tasksByDateKey.get(key) ?? []
          const isCurrentMonth = isSameMonth(day, monthCursor)
          const isSelected = selectedDate !== null && isSameDay(day, selectedDate)
          const tooltip = dayTasks.map((task) => task.title).join('\n')

          return (
            <button
              key={key}
              type="button"
              title={tooltip || undefined}
              onClick={() => setSelectedDate(day)}
              className="flex flex-col items-center justify-center py-0.5"
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] transition ${
                  isToday(day)
                    ? 'bg-primary text-white'
                    : isSelected
                      ? 'bg-primary/20 text-primary'
                      : 'text-text-base hover:bg-black/5'
                } ${isCurrentMonth ? '' : 'text-muted/50'}`}
              >
                {format(day, 'd')}
              </span>
              <span
                className={`mt-0.5 h-1 w-1 rounded-full ${dayTasks.length > 0 ? 'bg-warning' : 'bg-transparent'}`}
              />
            </button>
          )
        })}
      </div>
    </div>
  )
}
