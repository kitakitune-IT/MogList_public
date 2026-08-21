/**
 * このファイルは何をするファイルか:
 * 「解析中」画面(ルート `/analyzing`)を表示するページコンポーネントです。
 * マスコットから渡された画像を実際に解析APIへ送信し、結果に応じて
 * 解析結果確認画面へ自動的に移動する「つなぎ役」の画面です。
 *
 * このファイルの中でやっていること:
 * - pending source(画像・PDF・text)を読み取る
 * - 解析の開始・完了・失敗をもぐたへ通知し、解析中はタスク状況に応じた
 *   「解析中」の表情にする(画像・テキスト・PDFのどの入力でも同じ扱いにする)
 * - `runAnalysis`: 解析APIを呼び出し、結果によって次の挙動を分岐する
 *   - 解析自体が失敗した状態(status: 'failed')で返ってきた場合は、
 *     その場でエラー画面を表示する(OCR失敗などのケース)
 *   - 解析が成功していれば、結果をストアに保存して確認画面(/review/:id)へ移動する
 * - `mutate`ではなく`mutateAsync`を使っている理由: `mutate`のコールバックは
 *   タイミングによって呼ばれないことがあったため、Promiseを直接awaitできる
 *   `mutateAsync`に変更して確実性を高めている
 * - 画面がマウントされた時に自動で1回だけ解析を実行する(`startedRef`で二重実行を防止)
 * - 画像が届いていない/解析が失敗した/通信自体が失敗した、の3パターンでエラー表示を出す
 * - 解析が一瞬(モックの遅延など)で終わっても、もぐたの「解析中」表情や
 *   ローディング表示が一瞬でチラつかないよう、最低`MIN_ANALYSIS_MS`は表示され続けるようにする
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ApiError } from '@shared/types/api'
import { ErrorState } from '@renderer/components/feedback/ErrorState'
import { LoadingState } from '@renderer/components/feedback/LoadingState'
import { TaskErrorState } from '@renderer/components/feedback/TaskErrorState'
import { AnalysisSourcePreview } from '@renderer/components/analysis/AnalysisSourcePreview'
import { useAnalyzeAssignment } from '@renderer/hooks/useAnalysis'
import { delay } from '@renderer/lib/delay'
import { getErrorPresentation } from '@renderer/lib/errorMessages'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import { useAnalysisStore } from '@renderer/stores/analysisStore'
import { usePendingAnalysisSourceStore } from '@renderer/stores/pendingAnalysisSourceStore'

// 解析処理の見た目上の最短表示時間(実際の応答がこれより速くても、この時間まで待つ)
export const MIN_ANALYSIS_MS = 2000

export function AnalyzingPage(): JSX.Element {
  const navigate = useNavigate()
  const pendingSource = usePendingAnalysisSourceStore((state) => state.pendingSource)
  const setPendingSource = usePendingAnalysisSourceStore((state) => state.setPendingSource)
  const setCurrentAnalysis = useAnalysisStore((state) => state.setCurrentAnalysis)
  const { mutateAsync, reset } = useAnalyzeAssignment()
  const [analysisError, setAnalysisError] = useState<ApiError | null>(null)
  // 画面マウント時の自動実行を1回だけに制限するためのフラグ
  const startedRef = useRef(false)
  const requestInFlightRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  // Rejectされたエラーを画面自身の状態へ確実に保存する。React Queryの
  // observer状態だけに依存しないため、通信完了後にスピナーが残り続けない。
  const runAnalysis = useCallback(async (): Promise<void> => {
    if (!pendingSource || requestInFlightRef.current) return
    requestInFlightRef.current = true
    setAnalysisError(null)
    setCurrentAnalysis(null)
    reset()
    // もぐたを「解析中」の表情に切り替える。画像のドラッグ&ドロップの時だけは
    // もぐた側でも自前に切り替えているが、メニューから始めるテキスト・PDFや
    // 失敗後の再試行はこの画面が起点になるため、ここから必ず通知する
    // (通知が無いと、テキスト・PDFの解析中だけ通常の表情のままだった)
    notifyMascotEventSafely('analyzing-started')

    try {
      const startedAt = Date.now()
      const analysis = await mutateAsync(pendingSource)
      // 応答が速すぎても、もぐたの「解析中」表情が一瞬でチラつかないよう
      // 最低MIN_ANALYSIS_MSぶんは経過するまで待つ
      const elapsedMs = Date.now() - startedAt
      if (elapsedMs < MIN_ANALYSIS_MS) await delay(MIN_ANALYSIS_MS - elapsedMs)
      if (!mountedRef.current) return

      if (analysis.status !== 'completed' || !analysis.result) {
        const responseError = analysis.error
          ? new ApiError(analysis.error)
          : new ApiError({
              code: 'ANALYSIS_RESPONSE_INVALID',
              message: 'AI解析結果を確認できませんでした。もう一度お試しください。'
            })
        setAnalysisError(responseError)
        notifyMascotEventSafely('analyzing-failed')
        return
      }

      setCurrentAnalysis(analysis)
      navigate(`/review/${analysis.id}`, { replace: true })
      notifyMascotEventSafely('analyzing-done')
    } catch (error) {
      const safeError = toSafeAnalysisError(error)
      if (mountedRef.current) setAnalysisError(safeError)
      notifyMascotEventSafely('analyzing-failed')
    } finally {
      requestInFlightRef.current = false
    }
  }, [mutateAsync, navigate, pendingSource, reset, setCurrentAnalysis])

  const leaveAnalysis = useCallback(
    (destination: '/' | '/settings' | '/analyze/pdf' | '/analyze/text'): void => {
      reset()
      setAnalysisError(null)
      setCurrentAnalysis(null)
      setPendingSource(null)
      navigate(destination)
    },
    [navigate, reset, setCurrentAnalysis, setPendingSource]
  )

  // 画面が表示された時、pending sourceがあれば自動的に解析を開始する(初回のみ)
  useEffect(() => {
    if (!pendingSource || startedRef.current) return
    startedRef.current = true
    void runAnalysis()
  }, [pendingSource, runAnalysis])

  // ケース1: そもそも画像が読み込めていない(PendingImageListenerでの読み込み失敗)
  if (!pendingSource) {
    return (
      <div className="mx-auto mt-16 max-w-md">
        <ErrorState
          error={new Error('解析する資料を読み込めませんでした。もう一度入力を選択してください。')}
          onCancel={() => leaveAnalysis('/')}
          cancelLabel="入力選択へ戻る"
        />
      </div>
    )
  }

  // APIキー未設定は設定画面への導線を出す(汎用のErrorStateでコード別の案内を表示)。
  // それ以外の解析失敗は、デザイン通りのエラー画面(TaskErrorState)を表示する
  if (analysisError) {
    const inputRoute = pendingSource.kind === 'pdf' ? '/analyze/pdf' : pendingSource.kind === 'text' ? '/analyze/text' : '/'
    const sourceLabel = pendingSource.kind === 'pdf' ? 'PDF' : pendingSource.kind === 'text' ? 'テキスト' : '画像'
    const needsApiKey =
      analysisError.code === 'API_KEY_NOT_CONFIGURED' ||
      analysisError.code === 'API_KEY_INVALID'

    if (needsApiKey) {
      return (
        <div className="mx-auto mt-16 max-w-md">
          <ErrorState
            error={analysisError}
            onRetry={() => leaveAnalysis('/settings')}
            retryLabel="設定画面へ移動"
            onCancel={() => leaveAnalysis(inputRoute)}
            cancelLabel={`${sourceLabel}選択へ戻る`}
          />
        </div>
      )
    }

    const presentation = getErrorPresentation(analysisError.code)

    return (
      <TaskErrorState
        title={presentation.title}
        description={
          analysisError.code === 'UNKNOWN_ERROR'
            ? analysisError.message
            : presentation.description
        }
        onRetry={() => void runAnalysis()}
        retryLabel={`同じ${sourceLabel}でもう一度試す`}
        onCancel={() => leaveAnalysis(inputRoute)}
        cancelLabel={`${sourceLabel}選択へ戻る`}
      />
    )
  }

  // 通常時: 解析中の画像プレビューとローディング表示を出す
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <AnalysisSourcePreview source={pendingSource} compact />
      <LoadingState label="もぐもぐ解析中…" />
    </div>
  )
}

function toSafeAnalysisError(error: unknown): ApiError {
  if (error instanceof ApiError && error.code !== 'UNKNOWN_ERROR') return error
  return new ApiError({
    code: 'UNKNOWN_ERROR',
    message: '課題解析に失敗しました。もう一度お試しください。'
  })
}
