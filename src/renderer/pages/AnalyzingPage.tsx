/**
 * このファイルは何をするファイルか:
 * 「解析中」画面(ルート `/analyzing`)を表示するページコンポーネントです。
 * マスコットから渡された画像を実際に解析APIへ送信し、結果に応じて
 * 解析結果確認画面へ自動的に移動する「つなぎ役」の画面です。
 *
 * このファイルの中でやっていること:
 * - `pendingImage`(ストアに保存された、これから解析する画像)を読み取る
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
import { useAnalyzeImage } from '@renderer/hooks/useAnalysis'
import { delay } from '@renderer/lib/delay'
import { getErrorPresentation } from '@renderer/lib/errorMessages'
import { notifyMascotEventSafely } from '@renderer/lib/notifyMascotEventSafely'
import { useAnalysisStore } from '@renderer/stores/analysisStore'
import { usePendingImageStore } from '@renderer/stores/pendingImageStore'

// 解析処理の見た目上の最短表示時間(実際の応答がこれより速くても、この時間まで待つ)
export const MIN_ANALYSIS_MS = 2000

export function AnalyzingPage(): JSX.Element {
  const navigate = useNavigate()
  const pendingImage = usePendingImageStore((state) => state.pendingImage)
  const setPendingImage = usePendingImageStore((state) => state.setPendingImage)
  const setCurrentAnalysis = useAnalysisStore((state) => state.setCurrentAnalysis)
  const { mutateAsync, reset } = useAnalyzeImage()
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
    if (!pendingImage || requestInFlightRef.current) return
    requestInFlightRef.current = true
    setAnalysisError(null)
    setCurrentAnalysis(null)
    reset()

    try {
      const startedAt = Date.now()
      const analysis = await mutateAsync(pendingImage.file)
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
  }, [mutateAsync, navigate, pendingImage, reset, setCurrentAnalysis])

  const leaveAnalysis = useCallback(
    (destination: '/' | '/settings'): void => {
      reset()
      setAnalysisError(null)
      setCurrentAnalysis(null)
      setPendingImage(null)
      navigate(destination)
    },
    [navigate, reset, setCurrentAnalysis, setPendingImage]
  )

  // 画面が表示された時、pendingImageがあれば自動的に解析を開始する(初回のみ)
  useEffect(() => {
    if (!pendingImage || startedRef.current) return
    startedRef.current = true
    void runAnalysis()
  }, [pendingImage, runAnalysis])

  // ケース1: そもそも画像が読み込めていない(PendingImageListenerでの読み込み失敗)
  if (!pendingImage) {
    return (
      <div className="mx-auto mt-16 max-w-md">
        <ErrorState
          error={new Error('画像を読み込めませんでした。もう一度スクショまたはドラッグ＆ドロップしてください。')}
          onCancel={() => leaveAnalysis('/')}
          cancelLabel="画像選択へ戻る"
        />
      </div>
    )
  }

  // APIキー未設定は設定画面への導線を出す(汎用のErrorStateでコード別の案内を表示)。
  // それ以外の解析失敗は、デザイン通りのエラー画面(TaskErrorState)を表示する
  if (analysisError) {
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
            onCancel={() => leaveAnalysis('/')}
            cancelLabel="画像選択へ戻る"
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
        retryLabel="同じ画像でもう一度試す"
        onCancel={() => leaveAnalysis('/')}
        cancelLabel="画像選択へ戻る"
      />
    )
  }

  // 通常時: 解析中の画像プレビューとローディング表示を出す
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4">
      <img
        src={pendingImage.previewUrl}
        alt="解析中の画像"
        className="max-h-48 rounded-2xl border border-secondary/40 object-contain shadow"
      />
      <LoadingState label="もぐもぐ解析中…" />
    </div>
  )
}

function toSafeAnalysisError(error: unknown): ApiError {
  if (error instanceof ApiError && error.code !== 'UNKNOWN_ERROR') return error
  return new ApiError({
    code: 'UNKNOWN_ERROR',
    message: '画像解析に失敗しました。もう一度お試しください。'
  })
}
