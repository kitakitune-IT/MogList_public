/**
 * このファイルは何をするファイルか:
 * サイドバーのミニカレンダーで選んだ日付を、課題一覧画面(TaskListPage)と
 * 共有するためのZustandストアです。サイドバーとTaskListPageは別コンポーネントの
 * ため、選択状態をここに集約しています。
 *
 * このファイルの中でやっていること:
 * - `selectedDate`: 選択中の日付(未選択ならnull)
 * - `setSelectedDate`: 同じ日付をもう一度選んだら解除(トグル)する
 */

import { create } from 'zustand'

interface CalendarSelectionState {
  selectedDate: Date | null
  setSelectedDate: (date: Date | null) => void
}

export const useCalendarSelectionStore = create<CalendarSelectionState>((set, get) => ({
  selectedDate: null,
  setSelectedDate: (date) => {
    const current = get().selectedDate
    const isSameSelection = current && date && current.getTime() === date.getTime()
    set({ selectedDate: isSameSelection ? null : date })
  }
}))
