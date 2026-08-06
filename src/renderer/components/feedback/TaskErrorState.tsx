/**
 * このファイルは何をするファイルか:
 * 「画像が解析できない」「タスクが登録できない」時に表示する、
 * デザインモックアップ(error.png)通りの専用エラー画面です。
 * 一覧取得失敗などで使う汎用の`ErrorState`とは別に、画像→タスク登録の
 * 一連の流れの中で起きた失敗を、もぐたのイラスト付きで案内します。
 *
 * このファイルの中でやっていること:
 * - タイトル・説明文(既定は「画像が適していない場合があります。」)・
 *   もぐたのイラストを中央揃えで表示する
 * - `onRetry` / `onCancel` が渡された時だけ、対応するボタンを表示する
 */

import errorMoguta from '@renderer/assets/illustrations/error_moguta.png'

interface TaskErrorStateProps {
  title?: string
  description?: string
  onRetry?: () => void
  onCancel?: () => void
  retryLabel?: string
  cancelLabel?: string
}

export function TaskErrorState({
  title = 'タスクが登録できません！',
  description = '画像が適していない場合があります。',
  onRetry,
  onCancel,
  retryLabel = 'もう一度試す',
  cancelLabel = 'キャンセル'
}: TaskErrorStateProps): JSX.Element {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 pt-10 text-center">
      <p className="text-xl font-semibold text-text-base">{title}</p>
      <p className="text-sm text-primary">{description}</p>
      <img src={errorMoguta} alt="もぐた" className="h-48 w-48 object-contain" />
      {(onRetry || onCancel) && (
        <div className="flex gap-4 pt-2">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-full px-5 py-2 text-sm text-muted transition hover:bg-background"
            >
              {cancelLabel}
            </button>
          )}
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-full bg-primary px-8 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
            >
              {retryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
