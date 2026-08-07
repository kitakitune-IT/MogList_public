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
 * - `completedTask` が設定されたら、フォームの代わりに「登録完了」画面を表示する
 *   (別ルートへ移動せず、同じ画面内で状態を切り替えて完了画面にしている)
 * - `handleSubmit`: フォームの入力値から `CreateTaskInput` を組み立てて課題を登録する。
 *   登録に成功したら完了画面へ切り替え、待機中の画像もクリアする
 * - `handleChangeImage`: 「画像変更」ボタンで、この解析結果を破棄してタスク一覧へ戻る
 *   (別の画像をもぐたへドラッグ&ドロップ/スクショし直してもらう)
 * - 登録の成功/失敗を、トースト通知でユーザーに知らせる
 */

import { ImageOff } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { Task } from '@shared/types/api'
import { AnalysisReviewForm } from '@renderer/components/analysis/AnalysisReviewForm'
import { EmptyState } from '@renderer/components/feedback/EmptyState'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import { TaskRegisteredScreen } from '@renderer/components/task/TaskRegisteredScreen'
import { mapAnalysisResultToFormValues } from '@renderer/features/analysis/mapAnalysisToFormValues'
import { useCreateTask } from '@renderer/hooks/useTaskMutations'
import { combineDeadline } from '@renderer/lib/deadline'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import type { TaskFormValues } from '@renderer/schemas/taskForm'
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
  // 登録が完了した課題(まだnullなら未登録=フォーム表示中)
  const [completedTask, setCompletedTask] = useState<Task | null>(null)

  // URLのIDとストアに保存されている解析結果のIDが一致する時だけ、その結果を使う
  const analysis = currentAnalysis && currentAnalysis.id === analysisId ? currentAnalysis : null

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

  // 登録が完了していれば、フォームの代わりに完了画面を表示する
  // (もぐた経由の登録なので、画像を促すヒント文は出さない)
  if (completedTask) {
    return (
      <TaskRegisteredScreen
        task={completedTask}
        showHint={false}
        onClose={() => navigate('/')}
        onGoToList={() => navigate('/tasks')}
      />
    )
  }

  // フォームの「登録」が押された時の処理
  const handleSubmit = (values: TaskFormValues): void => {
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
        onSuccess: (task) => {
          // 完了状態に切り替え、待機中だった画像の情報もクリアしておく
          setCompletedTask(task)
          setPendingSource(null)
          // 主要状態の更新後、もぐたへ登録完了をbest-effortで伝える
          notifyMascotEventSafely('task-registered')
        },
        onError: () => {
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
        defaultValues={mapAnalysisResultToFormValues(analysis.result)}
        isSubmitting={createTaskMutation.isPending}
        onSubmit={handleSubmit}
        onChangeSource={handleChangeSource}
      />
    </div>
  )
}
