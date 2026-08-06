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
import { Calendar, Clock } from 'lucide-react'
import { useEffect } from 'react'
import { useForm } from 'react-hook-form'
import type { AssignmentAnalysis } from '@shared/types/api'
import { taskFormSchema, type TaskFormValues } from '@renderer/schemas/taskForm'
import { ImagePreview } from './ImagePreview'

// 入力欄(input/textarea)に共通で使うTailwindクラス。モックのオレンジ枠に合わせている
const inputClass =
  'w-full rounded-xl border border-primary/70 bg-surface px-3 py-2 text-sm text-text-base focus:border-primary focus:outline-none'

interface AnalysisReviewFormProps {
  analysis: AssignmentAnalysis
  defaultValues: TaskFormValues
  isSubmitting: boolean
  onSubmit: (values: TaskFormValues) => void
  onChangeImage: () => void
}

export function AnalysisReviewForm({
  analysis,
  defaultValues,
  isSubmitting,
  onSubmit,
  onChangeImage
}: AnalysisReviewFormProps): JSX.Element {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues
  })

  // 親から渡される解析結果(defaultValues)が変わるたびに、フォームの内容を作り直す
  useEffect(() => {
    reset(defaultValues)
  }, [defaultValues, reset])

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="grid gap-8 md:grid-cols-[320px_1fr]">
      <div className="space-y-4">
        <ImagePreview src={analysis.sourceImageUrl} />
        <button
          type="button"
          onClick={onChangeImage}
          className="w-full rounded-xl bg-primary py-2.5 text-sm font-medium text-white transition hover:opacity-90"
        >
          画像変更
        </button>
      </div>

      <div className="space-y-5">
        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">タスク名</label>
          <input {...register('title')} className={inputClass} placeholder="例: 第5回レポート" />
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
          <input {...register('submissionMethod')} className={inputClass} placeholder="例: teamsにPDFを提出" />
          {errors.submissionMethod && (
            <p className="mt-1 text-xs text-danger">{errors.submissionMethod.message}</p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-text-base">詳細</label>
          <textarea {...register('description')} rows={5} className={inputClass} />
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
