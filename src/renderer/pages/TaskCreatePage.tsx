/**
 * このファイルは何をするファイルか:
 * 課題一覧画面の「+」ボタンから遷移する、新規タスク登録画面(/tasks/new)です。
 * デザインモックアップに合わせ、2つの入力方法をこの1画面でサポートします。
 *
 * このファイルの中でやっていること:
 * - 常にregistration画像追加前.png/registration.png通りの2カラムレイアウト
 *   (左に画像プレビュー、右にフォーム)を表示する
 * - 画像未添付時は左側がカメラアイコンのプレースホルダーになっており、押すと
 *   画像を選べる。画像を選ぶと画像プレビュー＋「画像変更」ボタンに切り替わり、
 *   自動でAI解析が走ってタスク名・締切等をその場で埋める(内容はそのまま編集可能)
 * - 解析に失敗したら、デザイン通りのエラー画面(TaskErrorState)を表示する
 * - 「登録」で実際にタスクを作成する。登録が失敗した場合もエラー画面を表示する
 * - 登録完了後は、画像を使ったかどうかで完了画面の文言を出し分ける
 *   (画像あり→completion.png相当のヒントなし、画像なし→add_completion.png相当の
 *    「もぐたに画像を食べさせてね」ヒントあり)
 */

import { zodResolver } from '@hookform/resolvers/zod'
import { Camera } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import type { Task } from '@shared/types/api'
import { ImagePreview } from '@renderer/components/analysis/ImagePreview'
import { LoadingState } from '@renderer/components/feedback/LoadingState'
import { TaskErrorState } from '@renderer/components/feedback/TaskErrorState'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { TaskRegisteredScreen } from '@renderer/components/task/TaskRegisteredScreen'
import { mapAnalysisResultToFormValues } from '@renderer/features/analysis/mapAnalysisToFormValues'
import { useAnalyzeImage } from '@renderer/hooks/useAnalysis'
import { useCreateTask } from '@renderer/hooks/useTaskMutations'
import { combineDeadline } from '@renderer/lib/deadline'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import { emptyTaskFormValues, taskFormSchema, type TaskFormValues } from '@renderer/schemas/taskForm'

// 入力欄に共通で使うTailwindクラス(モックのオレンジ枠に合わせている)
const inputClass =
  'w-full rounded-xl border border-primary/70 bg-surface px-3 py-2 text-sm text-text-base focus:border-primary focus:outline-none'

export function TaskCreatePage(): JSX.Element {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const createTaskMutation = useCreateTask()
  const analyzeMutation = useAnalyzeImage()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null)
  const [sourceImageUrl, setSourceImageUrl] = useState<string | undefined>(undefined)
  const [analysisId, setAnalysisId] = useState<string | undefined>(undefined)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [analyzeFailed, setAnalyzeFailed] = useState(false)
  const [completedTask, setCompletedTask] = useState<Task | null>(null)

  useEffect(() => {
    return () => {
      if (imagePreviewUrl?.startsWith('blob:') && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(imagePreviewUrl)
      }
    }
  }, [imagePreviewUrl])

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors }
  } = useForm<TaskFormValues>({
    resolver: zodResolver(taskFormSchema),
    defaultValues: emptyTaskFormValues
  })

  // 選んだ画像でAI解析を実行し、成功したらフォームの内容を自動で埋める
  const runAnalysis = async (file: File): Promise<void> => {
    setIsAnalyzing(true)
    setAnalyzeFailed(false)
    // ダッシュボードから画像を選ぶこのフローは、もぐたへドラッグ&ドロップしていないため
    // もぐた側は「食べる」演出を経由しない。ここで明示的に解析中の表情へ切り替える
    notifyMascotEventSafely('analyzing-started')
    try {
      const analysis = await analyzeMutation.mutateAsync(file)
      if (analysis.status !== 'completed' || !analysis.result) {
        notifyMascotEventSafely('analyzing-failed')
        setAnalyzeFailed(true)
        return
      }
      setSourceImageUrl(analysis.sourceImageUrl)
      setAnalysisId(analysis.id)
      reset(mapAnalysisResultToFormValues(analysis.result))
      notifyMascotEventSafely('analyzing-done')
    } catch {
      notifyMascotEventSafely('analyzing-failed')
      setAnalyzeFailed(true)
    } finally {
      setIsAnalyzing(false)
    }
  }

  const handleFileSelected = (file: File): void => {
    setImageFile(file)
    setImagePreviewUrl(URL.createObjectURL(file))
    void runAnalysis(file)
  }

  const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.target.files?.[0]
    event.target.value = '' // 同じファイルを選び直しても変更イベントが発火するようにする
    if (file) handleFileSelected(file)
  }

  const handleChangeImage = (): void => fileInputRef.current?.click()

  const handleRemoveImage = (): void => {
    setImageFile(null)
    setImagePreviewUrl(null)
    setSourceImageUrl(undefined)
    setAnalysisId(undefined)
    setAnalyzeFailed(false)
    reset(emptyTaskFormValues)
  }

  const handleSave = (values: TaskFormValues): void => {
    if (createTaskMutation.isPending) return
    createTaskMutation.mutate(
      {
        title: values.title,
        deadline: combineDeadline(values.deadlineDate, values.deadlineTime),
        submissionMethod: values.submissionMethod || undefined,
        description: values.description || undefined,
        sourceImageUrl,
        // 元画像の元々のファイル名(サーバー保存名はUUIDベースのため、一覧表示用に別途渡す)
        sourceImageName: imageFile?.name,
        analysisId
      },
      {
        onSuccess: (task) => {
          setCompletedTask(task)
          // 主要状態の更新後、もぐたへ登録完了をbest-effortで伝える
          notifyMascotEventSafely('task-registered')
        },
        onError: () => showToast('登録に失敗しました。もう一度お試しください。', 'error')
      }
    )
  }

  // 常にマウントしておき、画像が選ばれた時にだけプログラム的にクリックする(非表示のinput)
  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      className="hidden"
      onChange={handleFileInputChange}
    />
  )

  if (completedTask) {
    return (
      <TaskRegisteredScreen
        task={completedTask}
        showHint={!imageFile}
        onClose={() => navigate('/')}
        onGoToList={() => navigate('/tasks')}
      />
    )
  }

  if (analyzeFailed) {
    return (
      <>
        {fileInput}
        <TaskErrorState
          title="タスクが登録できません！"
          description="画像が適していない場合があります。"
          onRetry={() => imageFile && void runAnalysis(imageFile)}
          retryLabel="同じ画像でもう一度試す"
          onCancel={handleRemoveImage}
          cancelLabel="画像を使わず入力する"
        />
      </>
    )
  }

  if (createTaskMutation.isError) {
    return (
      <>
        {fileInput}
        <TaskErrorState
          onRetry={() => void handleSubmit(handleSave)()}
          retryLabel="もう一度登録する"
          onCancel={() => navigate('/tasks')}
          cancelLabel="タスク一覧へ戻る"
        />
      </>
    )
  }

  return (
    <>
      {fileInput}
      <form onSubmit={handleSubmit(handleSave)} className="mx-auto max-w-3xl space-y-5">
        {/* registration画像追加前.png/registration.png通り、常に「解析結果」の見出しを出す */}
        <h1 className="text-2xl font-bold text-text-base">解析結果</h1>

        <div className="grid gap-8 md:grid-cols-[320px_1fr]">
          <div className="space-y-4">
            {imageFile && imagePreviewUrl ? (
              <>
                <ImagePreview src={imagePreviewUrl} />
                <button
                  type="button"
                  onClick={handleChangeImage}
                  disabled={isAnalyzing}
                  className="w-full rounded-xl bg-primary py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  画像変更
                </button>
                {isAnalyzing && <LoadingState label="もぐもぐ解析中…" />}
              </>
            ) : (
              // registration画像追加前.png通り、画像未添付時はカメラアイコンのプレースホルダーを押して画像を選ぶ
              <button
                type="button"
                onClick={handleChangeImage}
                aria-label="画像を追加(自動で入力できます)"
                className="flex h-80 w-full items-center justify-center rounded-xl bg-secondary/20 transition hover:opacity-80"
              >
                <Camera className="h-16 w-16 text-primary" />
              </button>
            )}
          </div>

          <div className="space-y-5">
            <div>
              <label className="mb-1 block text-sm font-medium text-text-base">タスク名</label>
              <input
                {...register('title')}
                disabled={isAnalyzing}
                className={inputClass}
                placeholder="例: デザインレビューの資料を準備する"
              />
              {errors.title && <p className="mt-1 text-xs text-danger">{errors.title.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-medium text-text-base">締切日</label>
                <input
                  type="date"
                  {...register('deadlineDate')}
                  disabled={isAnalyzing}
                  className={inputClass}
                />
                {errors.deadlineDate && (
                  <p className="mt-1 text-xs text-danger">{errors.deadlineDate.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-text-base">締切時間</label>
                <input
                  type="time"
                  {...register('deadlineTime')}
                  disabled={isAnalyzing}
                  className={inputClass}
                />
                {errors.deadlineTime && (
                  <p className="mt-1 text-xs text-danger">{errors.deadlineTime.message}</p>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-text-base">提出方法</label>
              <input
                {...register('submissionMethod')}
                disabled={isAnalyzing}
                className={inputClass}
                placeholder="例: teamsにPDF形式で提出"
              />
              {errors.submissionMethod && (
                <p className="mt-1 text-xs text-danger">{errors.submissionMethod.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-text-base">詳細</label>
              <textarea
                {...register('description')}
                disabled={isAnalyzing}
                rows={5}
                className={inputClass}
                placeholder="あと3ページで終わり"
              />
              {errors.description && (
                <p className="mt-1 text-xs text-danger">{errors.description.message}</p>
              )}
            </div>

            {/* registration画像追加前.png/registration.png通り、常に「登録」ボタン1つだけを右下に置く */}
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={createTaskMutation.isPending || isAnalyzing}
                className="rounded-full bg-primary px-8 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {createTaskMutation.isPending ? '登録中…' : '登録'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </>
  )
}
