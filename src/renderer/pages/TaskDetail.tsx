/**
 * このファイルは何をするファイルか:
 * 課題編集画面(ルート `/tasks/:taskId`)を表示するページコンポーネントです。
 * デザインモックアップ(edit.png)に合わせ、閲覧専用の「詳細表示」は廃止し、
 * 常に編集フォームだけを表示します(完了/未完了の切り替え・削除は一覧のカードから行う)。
 *
 * このファイルの中でやっていること:
 * - URLパラメータ(taskId)から `useTask()` で課題を取得し、フォームの初期値にする
 * - React Hook Form + Zod(taskFormSchema)で入力値を検証する
 * - 「変更」で更新し、一覧画面へ戻る。「キャンセル」は確認なしで一覧画面へ戻る
 */

import { zodResolver } from '@hookform/resolvers/zod'
import { Calendar, Clock } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate, useParams } from 'react-router-dom'
import { ErrorState } from '@renderer/components/feedback/ErrorState'
import { LoadingState } from '@renderer/components/feedback/LoadingState'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { useTask } from '@renderer/hooks/useTask'
import { useUpdateTask } from '@renderer/hooks/useTaskMutations'
import { combineDeadline, splitDeadline } from '@renderer/lib/deadline'
import { emptyTaskFormValues, taskFormSchema, type TaskFormValues } from '@renderer/schemas/taskForm'

// 入力欄に共通で使うTailwindクラス(モックのオレンジ枠に合わせている)
const inputClass =
  'w-full rounded-xl border border-primary/70 bg-surface px-3 py-2 text-sm text-text-base focus:border-primary focus:outline-none'

export function TaskDetail(): JSX.Element {
  const { taskId } = useParams<{ taskId: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { data: task, isLoading, isError, error, refetch } = useTask(taskId)
  const updateTaskMutation = useUpdateTask(taskId ?? '')

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: emptyTaskFormValues
  })

  // 課題データが取得できたら、フォームの初期値として詰め直す
  useEffect(() => {
    if (!task) return
    const { date, time } = splitDeadline(task.deadline)
    reset({
      title: task.title,
      subject: task.subject ?? '',
      deadlineDate: date,
      deadlineTime: time,
      submissionMethod: task.submissionMethod ?? '',
      description: task.description ?? ''
    })
  }, [task, reset])

  if (isLoading) return <LoadingState label="タスクを読み込み中…" />
  if (isError || !task) {
    return (
      <ErrorState
        error={error}
        onRetry={() => refetch()}
        onCancel={() => navigate('/tasks')}
        cancelLabel="一覧に戻る"
      />
    )
  }

  const handleSave = (values: TaskFormValues): void => {
    if (updateTaskMutation.isPending) return
    updateTaskMutation.mutate(
      {
        title: values.title,
        deadline: combineDeadline(values.deadlineDate, values.deadlineTime),
        submissionMethod: values.submissionMethod || null,
        description: values.description || null
      },
      {
        onSuccess: () => {
          showToast('タスクを変更しました。', 'success')
          navigate('/tasks')
        },
        onError: () => showToast('変更に失敗しました。もう一度お試しください。', 'error')
      }
    )
  }

  return (
    <form onSubmit={handleSubmit(handleSave)} className="mx-auto max-w-xl space-y-5">
      <div>
        <label className="mb-1 block text-sm font-medium text-text-base">タスク名</label>
        <input {...register('title')} className={inputClass} />
        {errors.title && <p className="mt-1 text-xs text-danger">{errors.title.message}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">締切日</label>
          <div className="relative">
            <input type="date" {...register('deadlineDate')} className={`${inputClass} pr-9`} />
            <Calendar className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          </div>
          {errors.deadlineDate && <p className="mt-1 text-xs text-danger">{errors.deadlineDate.message}</p>}
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">締切時間</label>
          <div className="relative">
            <input type="time" {...register('deadlineTime')} className={`${inputClass} pr-9`} />
            <Clock className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
          </div>
          {errors.deadlineTime && <p className="mt-1 text-xs text-danger">{errors.deadlineTime.message}</p>}
        </div>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-text-base">提出方法</label>
        <input {...register('submissionMethod')} className={inputClass} />
        {errors.submissionMethod && (
          <p className="mt-1 text-xs text-danger">{errors.submissionMethod.message}</p>
        )}
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium text-text-base">詳細</label>
        <textarea {...register('description')} rows={5} className={inputClass} />
        {errors.description && <p className="mt-1 text-xs text-danger">{errors.description.message}</p>}
      </div>

      <div className="flex items-center justify-center gap-4 pt-2">
        <button
          type="button"
          onClick={() => navigate('/tasks')}
          className="rounded-full px-5 py-2 text-sm text-muted transition hover:bg-background"
        >
          キャンセル
        </button>
        <button
          type="submit"
          disabled={updateTaskMutation.isPending}
          className="rounded-full bg-primary px-8 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
        >
          {updateTaskMutation.isPending ? '変更中…' : '変更'}
        </button>
      </div>
    </form>
  )
}
