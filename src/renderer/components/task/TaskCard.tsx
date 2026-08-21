/**
 * このファイルは何をするファイルか:
 * 課題一覧で使われる、課題1件分のカード表示コンポーネントです。
 * デザインモックアップ(task_card.png・完了タスク.png)に合わせ、状態アイコン・詳細・
 * 締切バッジ・解析元ファイル名・削除/編集ボタンを1枚のカードにまとめています。
 *
 * このファイルの中でやっていること:
 * - 締切24時間以内、または期限切れなら赤枠+炎アイコンにする
 * - 完了したタスクは、完了タスク.png通りのオレンジ寄りの背景色にする
 * - 左の丸アイコンをクリックすると、完了/未完了をその場で切り替える
 *   (完了時は「どんぐり」アイコンに変わる)
 * - 締切を「MM/DD HH:mm」の丸いバッジで表示する(状態に応じて色を変える)
 * - `sourceImageName`(解析元のファイル名)をそのまま表示する(無ければ「該当なし」)
 * - 鉛筆アイコン(編集)は課題の編集画面(/tasks/:taskId)へ、ゴミ箱アイコンは
 *   確認ダイアログを挟んでから削除する
 * - カード自体はボタン類以外どこを押しても何も起きない
 *   (以前は全体がリンクになっており、意図せず編集画面へ移動してしまっていたため)
 */

import { format, parseISO } from 'date-fns'
import { ChevronDown, ChevronUp, Clock, Flame, ImageIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Task } from '@shared/types/api'
import acornIcon from '@renderer/assets/illustrations/acorn.png'
import deleteIcon from '@renderer/assets/icons/delete.png'
import editIcon from '@renderer/assets/icons/edit.png'
import { ConfirmDialog } from '@renderer/components/feedback/ConfirmDialog'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { useDeleteTask, useUpdateTaskStatus } from '@renderer/hooks/useTaskMutations'
import { useElementOverflow } from '@renderer/hooks/useElementOverflow'
import { isDueSoon, isTaskOverdue } from '@renderer/lib/taskStatus'

export function TaskCard({ task }: { task: Task }): JSX.Element {
  const navigate = useNavigate()
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const toggleButtonRef = useRef<HTMLButtonElement>(null)
  const deleteTaskMutation = useDeleteTask()
  const updateStatusMutation = useUpdateTaskStatus()
  const { showToast } = useToast()

  const isCompleted = task.status === 'completed'
  // 締切24時間以内、または期限切れなら赤枠+炎アイコンにする。
  // `isDueSoon`は期限切れと排他になったため、期限切れも急ぎ扱いにするには明示的に足す
  const isUrgent = !isCompleted && (isDueSoon(task) || isTaskOverdue(task.deadline, task.status))
  const borderClass = isUrgent ? 'border-danger' : 'border-primary/60'
  const badgeClass = isUrgent ? 'bg-danger text-white' : 'bg-primary text-white'
  // 完了タスク.pngに合わせ、完了したタスクだけ背景をオレンジ寄りの色にする
  const backgroundClass = isCompleted ? 'bg-[#FBE0B3]' : 'bg-surface'
  const imageLabel = task.sourceImageName ?? '該当なし'
  const contentId = `task-card-content-${task.id}`
  const descriptionOverflow = useElementOverflow<HTMLParagraphElement>(
    task.description,
    !expanded
  )
  const subjectOverflow = useElementOverflow<HTMLSpanElement>(task.subject, !expanded)
  const submissionOverflow = useElementOverflow<HTMLSpanElement>(
    task.submissionMethod,
    !expanded
  )
  const canExpand =
    expanded ||
    descriptionOverflow.isOverflowing ||
    subjectOverflow.isOverflowing ||
    submissionOverflow.isOverflowing

  useEffect(() => {
    setExpanded(false)
  }, [task.id, task.description, task.subject, task.submissionMethod])

  // 開閉でカードの高さが変わってもボタンを押せる位置に留める。
  // 展開するとボタンが下へ移動するため、画面外へ出た場合は見える位置まで戻す
  // (戻さないと、さっきまでボタンがあった場所を押しても本文に当たるだけで
  //  「折りたたむが効かない」ように見えてしまう)
  useEffect(() => {
    const button = toggleButtonRef.current
    if (!button) return
    const { top, bottom } = button.getBoundingClientRect()
    if (top < 0 || bottom > window.innerHeight) {
      button.scrollIntoView({ block: 'nearest' })
    }
  }, [expanded])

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

          {(task.description || task.subject || task.submissionMethod) && (
            <div id={contentId} className="mt-1.5 min-w-0">
              {task.description && (
                <div className="flex min-w-0 items-start gap-1.5 text-sm text-muted">
                  <span className="shrink-0 text-xs font-semibold text-text-base/70">内容:</span>
                  {/* 展開時は高さを制限してカード内スクロールにする。
                      制限しないと長い説明でカードが数百px伸び、「折りたたむ」ボタンが
                      画面外まで押し出されて押せなくなってしまう */}
                  <p
                    ref={descriptionOverflow.ref}
                    className={
                      expanded
                        ? 'min-w-0 max-h-56 overflow-y-auto whitespace-pre-wrap break-words'
                        : 'min-w-0 line-clamp-2'
                    }
                  >
                    {task.description}
                  </p>
                </div>
              )}

              {(task.subject || task.submissionMethod) && (
                <div className="mt-1 flex min-w-0 flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted">
                  {task.subject && (
                    <span className="flex min-w-0 max-w-full items-baseline gap-1">
                      <span className="shrink-0 font-semibold text-text-base/70">科目:</span>
                      <span
                        ref={subjectOverflow.ref}
                        title={task.subject}
                        className={expanded ? 'min-w-0 break-words' : 'min-w-0 truncate'}
                      >
                        {task.subject}
                      </span>
                    </span>
                  )}
                  {task.submissionMethod && (
                    <span className="flex min-w-0 max-w-full items-baseline gap-1">
                      <span className="shrink-0 font-semibold text-text-base/70">
                        提出方法:
                      </span>
                      <span
                        ref={submissionOverflow.ref}
                        title={task.submissionMethod}
                        className={expanded ? 'min-w-0 break-words' : 'min-w-0 truncate'}
                      >
                        {task.submissionMethod}
                      </span>
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${badgeClass}`}
            >
              <Clock className="h-3.5 w-3.5" />
              <span className="font-semibold">期限:</span>
              {format(parseISO(task.deadline), 'MM/dd HH:mm')}
            </span>
            <span className="inline-flex min-w-0 max-w-[55%] items-center gap-1 text-xs text-muted">
              <ImageIcon className="h-3.5 w-3.5" />
              <span className="shrink-0 font-semibold text-text-base/70">解析元:</span>
              <span className="min-w-0 truncate" title={task.sourceImageName ?? undefined}>
                {imageLabel}
              </span>
            </span>
          </div>

          {canExpand && (
            <div className="mt-1 flex justify-end">
              {/* アイコンだけだと折りたためることに気づかれにくいため、文言も添える */}
              <button
                ref={toggleButtonRef}
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                aria-controls={contentId}
                aria-label={expanded ? '内容を折りたたむ' : '内容をすべて表示'}
                className="flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted transition hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {expanded ? (
                  <>
                    折りたたむ
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  </>
                ) : (
                  <>
                    全文を表示
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </button>
            </div>
          )}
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
