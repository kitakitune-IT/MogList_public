/**
 * このファイルは何をするファイルか:
 * 課題一覧で使われる、課題1件分のカード表示コンポーネントです。
 * デザインモックアップ(task_card.png・完了タスク.png)に合わせ、状態アイコン・詳細・
 * 締切バッジ・元画像ファイル名・削除/編集ボタンを1枚のカードにまとめています。
 *
 * このファイルの中でやっていること:
 * - `isDueSoon`(締切24時間以内、期限切れも含む)なら赤枠+炎アイコンにする
 * - 完了したタスクは、完了タスク.png通りのオレンジ寄りの背景色にする
 * - 左の丸アイコンをクリックすると、完了/未完了をその場で切り替える
 *   (完了時は「どんぐり」アイコンに変わる)
 * - 締切を「MM/DD HH:mm」の丸いバッジで表示する(状態に応じて色を変える)
 * - `sourceImageName`(元画像のファイル名)をそのまま表示する(無ければ「該当なし」)
 * - 鉛筆アイコン(編集)は課題の編集画面(/tasks/:taskId)へ、ゴミ箱アイコンは
 *   確認ダイアログを挟んでから削除する
 * - カード自体はボタン類以外どこを押しても何も起きない
 *   (以前は全体がリンクになっており、意図せず編集画面へ移動してしまっていたため)
 */

import { format, parseISO } from 'date-fns'
import { Clock, Flame, ImageIcon } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Task } from '@shared/types/api'
import acornIcon from '@renderer/assets/illustrations/acorn.png'
import deleteIcon from '@renderer/assets/icons/delete.png'
import editIcon from '@renderer/assets/icons/edit.png'
import { ConfirmDialog } from '@renderer/components/feedback/ConfirmDialog'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { useDeleteTask, useUpdateTaskStatus } from '@renderer/hooks/useTaskMutations'
import { isDueSoon } from '@renderer/lib/taskStatus'

export function TaskCard({ task }: { task: Task }): JSX.Element {
  const navigate = useNavigate()
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const deleteTaskMutation = useDeleteTask()
  const updateStatusMutation = useUpdateTaskStatus()
  const { showToast } = useToast()

  const isCompleted = task.status === 'completed'
  const isUrgent = !isCompleted && isDueSoon(task)
  const borderClass = isUrgent ? 'border-danger' : 'border-primary/60'
  const badgeClass = isUrgent ? 'bg-danger text-white' : 'bg-primary text-white'
  // 完了タスク.pngに合わせ、完了したタスクだけ背景をオレンジ寄りの色にする
  const backgroundClass = isCompleted ? 'bg-[#FBE0B3]' : 'bg-surface'
  const imageLabel = task.sourceImageName ?? '該当なし'

  const handleDelete = (): void => {
    setConfirmDeleteOpen(false)
    deleteTaskMutation.mutate(task.id, {
      onSuccess: () => showToast('タスクを削除しました。', 'success'),
      onError: () => showToast('削除に失敗しました。もう一度お試しください。', 'error')
    })
  }

  // 丸(またはどんぐり)アイコンをクリックした時、完了/未完了をその場で切り替える
  const handleToggleStatus = (): void => {
    if (updateStatusMutation.isPending) return
    updateStatusMutation.mutate(
      { taskId: task.id, status: isCompleted ? 'incomplete' : 'completed' },
      { onError: () => showToast('状態の更新に失敗しました。もう一度お試しください。', 'error') }
    )
  }

  return (
    <>
      <div
        className={`flex items-start gap-4 rounded-2xl border-2 px-5 py-4 ${borderClass} ${backgroundClass}`}
      >
        {/* 状態アイコン: 締切24時間以内(未完了)=炎、完了=どんぐり、それ以外=空丸 */}
        <button
          type="button"
          onClick={handleToggleStatus}
          aria-label={isCompleted ? '未完了に戻す' : '完了にする'}
          className="mt-1 shrink-0"
        >
          {isUrgent ? (
            <Flame className="h-6 w-6 text-danger" />
          ) : isCompleted ? (
            <img src={acornIcon} alt="完了" className="h-6 w-6 object-contain" />
          ) : (
            <div className="h-6 w-6 rounded-full border-2 border-primary/70" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="truncate text-base font-semibold text-text-base">{task.title}</p>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                aria-label="削除"
                className="rounded-lg p-1 transition hover:bg-primary/10"
              >
                <img src={deleteIcon} alt="" className="h-4 w-4 object-contain" />
              </button>
              <button
                type="button"
                onClick={() => navigate(`/tasks/${task.id}`)}
                aria-label="編集"
                className="rounded-lg p-1 transition hover:bg-primary/10"
              >
                <img src={editIcon} alt="" className="h-4 w-4 object-contain" />
              </button>
            </div>
          </div>

          {task.description && <p className="mt-1 truncate text-sm text-muted">{task.description}</p>}
          {task.submissionMethod && (
            <p className="mt-0.5 truncate text-sm text-muted">{task.submissionMethod}</p>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${badgeClass}`}
            >
              <Clock className="h-3.5 w-3.5" />
              {format(parseISO(task.deadline), 'MM/dd HH:mm')}
            </span>
            <span className="inline-flex items-center gap-1 text-xs text-muted">
              <ImageIcon className="h-3.5 w-3.5" />
              {imageLabel}
            </span>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="タスクを削除しますか？"
        confirmLabel="削除"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  )
}
