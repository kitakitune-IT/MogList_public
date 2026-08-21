/**
 * このファイルは何をするファイルか:
 * 解析結果確認画面(ルート `/review/:analysisId`)を表示するページコンポーネントです。
 * デザインモックアップ(registration.png)に合わせ、AIの解析結果を1つの画面で
 * 表示・編集し、「登録」ボタンで実際の課題として登録する流れをまとめています。
 *
 * このファイルの中でやっていること:
 * - URLの `analysisId` と、ストアに保存されている `currentAnalysis` を突き合わせ、
 *   一致していれば解析結果を表示する。一致しない(=結果が無い、ウィンドウ再読み込み等で
 *   消えた)場合は「見つかりません」という案内を表示する
 * - `handleSubmit`: フォームの入力値から `CreateTaskInput` を組み立てて課題を登録する。
 *   登録に成功したら一覧へ遷移し、Reviewのunmount時に解析用stateをクリアする
 * - `handleChangeImage`: 「画像変更」ボタンで、この解析結果を破棄してタスク一覧へ戻る
 *   (別の画像をもぐたへドラッグ&ドロップ/スクショし直してもらう)
 * - 登録の成功/失敗を、トースト通知でユーザーに知らせる
 */

import { ImageOff } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AnalysisReviewForm } from '@renderer/components/analysis/AnalysisReviewForm'
import { EmptyState } from '@renderer/components/feedback/EmptyState'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { mapAnalysisResultToFormValues } from '@renderer/features/analysis/mapAnalysisToFormValues'
import { useCreateTask } from '@renderer/hooks/useTaskMutations'
import { combineDeadline } from '@renderer/lib/deadline'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import { emptyTaskFormValues, type TaskFormValues } from '@renderer/schemas/taskForm'
import { useAnalysisStore } from '@renderer/stores/analysisStore'
import { usePendingAnalysisSourceStore } from '@renderer/stores/pendingAnalysisSourceStore'

export function AnalysisReview(): JSX.Element {
  const { analysisId } = useParams<{ analysisId: string }>()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const currentAnalysis = useAnalysisStore((state) => state.currentAnalysis)
  const setCurrentAnalysis = useAnalysisStore((state) => state.setCurrentAnalysis)
  const pendingSource = usePendingAnalysisSourceStore((state) => state.pendingSource)
  const setPendingSource = usePendingAnalysisSourceStore((state) => state.setPendingSource)
  const createTaskMutation = useCreateTask()
  const shouldCleanupAfterSave = useRef(false)
  const submissionStarted = useRef(false)

  // 保存成功後は先に一覧へ遷移し、Reviewが画面から外れた時点で一時stateを破棄する。
  // stateを先に消してReviewを再renderすると、正常な保存でもfallbackが表示されるため。
  useEffect(
    () => () => {
      if (!shouldCleanupAfterSave.current) return
      setCurrentAnalysis(null)
      setPendingSource(null)
    },
    [setCurrentAnalysis, setPendingSource]
  )

  // URLのIDとストアに保存されている解析結果のIDが一致する時だけ、その結果を使う
  const analysis = currentAnalysis && currentAnalysis.id === analysisId ? currentAnalysis : null

  // 解析結果が変わった時だけ新しいオブジェクトにする。毎回作り直すと、
  // フォーム側の`reset(defaultValues)`が再renderのたびに走ってしまい、
  // 入力エラーの表示や手で直した内容がすぐ消えてしまう
  // (「登録」を押しても何も起きないように見える原因だった)
  const defaultValues = useMemo(
    () => (analysis?.result ? mapAnalysisResultToFormValues(analysis.result) : emptyTaskFormValues),
    [analysis?.result]
  )

  // 解析結果が見つからない場合(リロード等でストアの中身が消えた場合)の表示
  if (!analysis || !pendingSource) {
    return (
      <EmptyState
        icon={ImageOff}
        title="解析結果が見つかりません"
        description="この解析結果は保持されていません。もう一度解析する資料を選択してください。"
        action={
          <button
            type="button"
            onClick={() => navigate('/')}
            className="rounded-full bg-primary px-5 py-2 text-sm font-medium text-white"
          >
            タスク一覧へ戻る
          </button>
        }
      />
    )
  }

  // フォームの「登録」が押された時の処理
  const handleSubmit = (values: TaskFormValues): void => {
    if (submissionStarted.current) return
    submissionStarted.current = true
    createTaskMutation.mutate(
      {
        title: values.title,
        deadline: combineDeadline(values.deadlineDate, values.deadlineTime),
        submissionMethod: values.submissionMethod || undefined,
        description: values.description || undefined,
        sourceImageUrl: analysis.sourceImageUrl,
        // 元画像の元々のファイル名(サーバー保存名はUUIDベースで意味を持たないため、
        // 撮影/選択した時点のFileオブジェクトからここで拾っておく)
        sourceImageName: pendingSource.kind === 'text' ? undefined : pendingSource.file.name,
        analysisId: analysis.id
      },
      {
        onSuccess: () => {
          shouldCleanupAfterSave.current = true
          notifyMascotEventSafely('task-registered')
          // Back操作で破棄済みのReviewへ戻らないよう、履歴を置き換えて一覧へ移動する。
          navigate('/tasks', { replace: true })
        },
        onError: () => {
          submissionStarted.current = false
          showToast('課題の登録に失敗しました。もう一度お試しください。', 'error')
        }
      }
    )
  }

  // 「画像変更」ボタンが押された時の処理。この解析結果を破棄し、一覧へ戻る
  const handleChangeSource = (): void => {
    const destination =
      pendingSource.kind === 'pdf' ? '/analyze/pdf' : pendingSource.kind === 'text' ? '/analyze/text' : '/tasks'
    setCurrentAnalysis(null)
    setPendingSource(null)
    navigate(destination)
    // 主要状態の更新と遷移後、もぐたを通常表情へbest-effortで戻す
    notifyMascotEventSafely('review-cancelled')
  }

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold text-text-base">解析結果</h1>
      <AnalysisReviewForm
        analysis={analysis}
        source={pendingSource}
        defaultValues={defaultValues}
        isSubmitting={createTaskMutation.isPending}
        onSubmit={handleSubmit}
        onChangeSource={handleChangeSource}
      />
    </div>
  )
}
