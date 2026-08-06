/**
 * このファイルは何をするファイルか:
 * タスク登録が完了した時に表示する、共通の完了画面です。
 * もぐた経由(スクショ→ドラッグ&ドロップ)の登録確認画面(AnalysisReview)と、
 * 「+」ボタンからの手動登録画面(TaskCreatePage)の両方から使われます。
 *
 * このファイルの中でやっていること:
 * - `showHint`がtrueの時だけ「もぐたに画像を食べさせてね。」の案内文を出す
 *   (completion.png=ヒントなし/add_completion.png=ヒントあり、の2パターンに対応)
 *   - もぐた経由、または「+」ボタンで画像を使って登録した場合 → ヒントなし
 *   - 「+」ボタンで画像を使わず手動入力のみで登録した場合 → ヒントあり
 *     (次はもぐたに画像を食べさせる方法もあるよ、と案内する)
 * - カレンダー連携状態を表示する(連携失敗時もタスク登録自体は成功として扱う)
 */

import type { Task } from '@shared/types/api'
import { CalendarSyncBadge } from '@renderer/components/task/CalendarSyncBadge'

interface TaskRegisteredScreenProps {
  task: Task
  showHint: boolean
  onClose: () => void
  onGoToList: () => void
}

export function TaskRegisteredScreen({
  task,
  showHint,
  onClose,
  onGoToList
}: TaskRegisteredScreenProps): JSX.Element {
  return (
    <div className="mx-auto mt-10 max-w-md space-y-6 rounded-2xl bg-background p-10 text-center">
      <div>
        <p className="text-xl font-semibold text-text-base">タスクを登録しました！</p>
        {showHint && <p className="mt-2 text-sm text-text-base">もぐたに画像を食べさせてね。</p>}
        <p className="mt-6 text-sm text-primary">{task.title}</p>
      </div>
      <div className="flex flex-col items-center gap-1">
        <CalendarSyncBadge sync={task.calendarSync} />
        {/* カレンダー連携だけ失敗した場合も、課題登録自体は成功として表示する(仕様通り) */}
        {task.calendarSync?.status === 'failed' && (
          <p className="text-xs text-danger">{task.calendarSync.error?.message}</p>
        )}
      </div>
      <div className="flex justify-center gap-4 pt-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full px-5 py-2 text-sm text-muted transition hover:bg-surface"
        >
          閉じる
        </button>
        <button
          type="button"
          onClick={onGoToList}
          className="rounded-full bg-primary px-8 py-2.5 text-sm font-medium text-text-base transition hover:opacity-90"
        >
          タスク一覧へ
        </button>
      </div>
    </div>
  )
}
