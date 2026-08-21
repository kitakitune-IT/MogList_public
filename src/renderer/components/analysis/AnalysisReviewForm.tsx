/**
 * このファイルは何をするファイルか:
 * 解析結果確認画面(/review/:analysisId)の中心となる、フォーム部分のコンポーネントです。
 * デザインモックアップ(registration.png)に合わせ、画像とすべての入力項目
 * (タスク名/締切日/締切時間/提出方法/詳細)を1つの画面にまとめています
 * (以前は確認→詳細入力の2画面に分けていましたが、解析結果が二重に表示されているように
 *  見えてわかりにくいという指摘を受け、デザイン通りの1画面構成に統合しました)。
 *
 * このファイルの中でやっていること:
 * - React Hook Form(`useForm`)でフォームの状態管理を行い、Zodスキーマ(taskFormSchema)で
 *   入力値のバリデーションを行う
 * - 解析結果(defaultValues)が変わったら、`reset()` でフォームの内容を最新化する
 *   (「もう一度解析」で新しい結果が来た時に反映されるようにするため)
 * - 左側に元画像プレビューと「画像変更」ボタン(押すと解析前の状態に戻り、
 *   別の画像を選び直せる)を表示する
 * - 右側にタスク名・締切日時・提出方法・詳細の入力欄を並べ、「登録」ボタンで確定する
 */

import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef } from 'react'
import { useForm, type FieldErrors } from 'react-hook-form'
import type { AssignmentAnalysis } from '@shared/types/api'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { taskFormSchema, type TaskFormValues } from '@renderer/schemas/taskForm'
import type { PendingAnalysisSource } from '@renderer/stores/pendingAnalysisSourceStore'
import { AnalysisSourcePreview } from './AnalysisSourcePreview'

// 入力欄(input/textarea)に共通で使うTailwindクラス。モックのオレンジ枠に合わせている
const inputClass =
  'w-full rounded-xl border border-primary/70 bg-surface px-3 py-2 text-sm text-text-base focus:border-primary focus:outline-none'

interface AnalysisReviewFormProps {
  analysis: AssignmentAnalysis
  source: PendingAnalysisSource
  defaultValues: TaskFormValues
  isSubmitting: boolean
  onSubmit: (values: TaskFormValues) => void
  onChangeSource: () => void
}

export function AnalysisReviewForm({
  analysis,
  source,
  defaultValues,
  isSubmitting,
  onSubmit,
  onChangeSource
}: AnalysisReviewFormProps): JSX.Element {
  const changeLabel = source.kind === 'pdf' ? 'PDF変更' : source.kind === 'text' ? 'テキスト変更' : '画像変更'
  const { showToast } = useToast()
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues
  })

  // 親から渡される解析結果(defaultValues)が変わるたびに、フォームの内容を作り直す。
  // ただし「中身が本当に変わった時」だけにする。オブジェクトの同一性だけで判定すると、
  // 親が毎renderで新しいオブジェクトを渡した場合に毎回resetが走り、
  // 入力エラーの表示やユーザーが手で直した内容が即座に消えてしまう
  // (「登録」を押しても何も起きないように見える原因だった)
  const appliedValuesRef = useRef<string | null>(null)
  useEffect(() => {
    const serialized = JSON.stringify(defaultValues)
    if (appliedValuesRef.current === serialized) return
    appliedValuesRef.current = serialized
    reset(defaultValues)
  }, [defaultValues, reset])

  // 入力に不備があると送信は行われないが、既定では該当欄の下に小さな赤い文字が
  // 出るだけなので、「登録ボタンが反応しない」ように見えてしまう。
  // (AIが生成した説明が2000文字を超えている時などに起きやすい)
  // トーストで理由を知らせ、最初の不備の位置まで画面をスクロールする。
  const handleInvalid = (formErrors: FieldErrors<TaskFormValues>): void => {
    const firstMessage = Object.values(formErrors).find((error) => error?.message)?.message
    showToast(firstMessage ?? '入力内容を確認してください。', 'error')
    document
      .querySelector('[data-invalid="true"]')
      ?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }

  return (
    <form
      onSubmit={handleSubmit(onSubmit, handleInvalid)}
      className="grid gap-8 md:grid-cols-[320px_1fr]"
    >
      <div className="space-y-4">
        <AnalysisSourcePreview source={source} imageSrc={analysis.sourceImageUrl} />
        <button
          type="button"
          onClick={onChangeSource}
          className="w-full rounded-xl bg-primary py-2.5 text-sm font-medium text-white transition hover:opacity-90"
        >
          {changeLabel}
        </button>
      </div>

      <div className="space-y-5">
        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">タスク名</label>
          <input
            {...register('title')}
            data-invalid={errors.title ? 'true' : undefined}
            className={inputClass}
            placeholder="例: 第5回レポート"
          />
          {errors.title && <p className="mt-1 text-xs text-danger">{errors.title.message}</p>}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-text-base">締切日</label>
            <input
              type="date"
              {...register('deadlineDate')}
              data-invalid={errors.deadlineDate ? 'true' : undefined}
              className={inputClass}
            />
            {errors.deadlineDate && <p className="mt-1 text-xs text-danger">{errors.deadlineDate.message}</p>}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-text-base">締切時間</label>
            <input
              type="time"
              {...register('deadlineTime')}
              data-invalid={errors.deadlineTime ? 'true' : undefined}
              className={inputClass}
            />
            {errors.deadlineTime && <p className="mt-1 text-xs text-danger">{errors.deadlineTime.message}</p>}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">提出方法</label>
          <input
            {...register('submissionMethod')}
            data-invalid={errors.submissionMethod ? 'true' : undefined}
            className={inputClass}
            placeholder="例: teamsにPDFを提出"
          />
          {errors.submissionMethod && (
            <p className="mt-1 text-xs text-danger">{errors.submissionMethod.message}</p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">詳細</label>
          <textarea
            {...register('description')}
            data-invalid={errors.description ? 'true' : undefined}
            rows={5}
            className={inputClass}
          />
          {errors.description && <p className="mt-1 text-xs text-danger">{errors.description.message}</p>}
        </div>

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="rounded-full bg-primary px-8 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
          >
            {isSubmitting ? '登録中…' : '登録'}
          </button>
        </div>
      </div>
    </form>
  )
}
