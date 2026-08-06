/**
 * このファイルは何をするファイルか:
 * 「本当に削除しますか？」のような、確認を求める共通のモーダルダイアログです。
 * デザインモックアップ(delete.png)に合わせ、クリーム色の背景・中央揃えの大きな見出し・
 * オレンジ色の確定ボタンで統一しています。
 * 課題削除など、取り消しが難しい操作の前に表示されます。
 *
 * このファイルの中でやっていること:
 * - `open` がfalseの時は何も表示しない(null を返す)
 * - 画面全体を覆う半透明の背景(オーバーレイ)を表示し、そこをクリックするとキャンセル扱いにする
 * - ダイアログ本体をクリックしてもキャンセルされないよう、`stopPropagation()` でクリックの
 *   伝播を止める
 * - 確定ボタンは常にオレンジ(primary色)にする(モックに合わせ、危険操作でも赤にしない)
 */

interface ConfirmDialogProps {
  open: boolean
  title: string
  description?: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = '削除する',
  cancelLabel = 'キャンセル',
  onConfirm,
  onCancel
}: ConfirmDialogProps): JSX.Element | null {
  // 表示フラグがfalseなら何も描画しない
  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onCancel} // 背景(オーバーレイ)をクリックしたらキャンセル扱いにする
    >
      <div
        className="w-full max-w-md rounded-2xl bg-background p-10 text-center shadow-xl"
        onClick={(event) => event.stopPropagation()} // ダイアログ本体のクリックは外側へ伝播させない
      >
        <p className="text-2xl font-semibold text-text-base">{title}</p>
        {description && <p className="mt-3 text-sm text-muted">{description}</p>}
        <div className="mt-10 flex items-center justify-center gap-8">
          <button
            type="button"
            onClick={onCancel}
            className="text-sm text-muted transition hover:opacity-70"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-full bg-primary px-10 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
