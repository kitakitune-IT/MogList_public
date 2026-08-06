/**
 * このファイルは何をするファイルか:
 * スクショ撮影直後に表示される、小さなプレビューウィンドウの中身です。
 * 「スクショを撮ったら、すぐに解析が始まる」のではなく、撮った画像を
 * 一旦デスクトップ上に置いておき、ユーザー自身の手でもぐたへドラッグ&ドロップして
 * 食べさせる、という一連の体験を作るための画面です。
 *
 * このファイルの中でやっていること:
 * - このウィンドウを開いたURLのクエリパラメータ(`filePath`)から、
 *   表示する画像ファイルのパスを受け取る
 * - `window.mogulis.readFile`でファイルの中身を読み込み、Blob URLを作って表示する
 *   (`fetch()`や`<img src="file://...">`は開発サーバーのhttp://localhost originから
 *    file://を読み込めないため使えない。メインウィンドウ側の仕組みと同じ理由)
 * - 画像の上でマウスを押し下げてから動かすと、このウィンドウ自体をマウスに追従させて
 *   実際に動かす(もぐた自身をドラッグで動かす仕組みと同じパターン)。
 *   ElectronのOSネイティブファイルドラッグ(`webContents.startDrag`)は別ウィンドウ間だと
 *   メインプロセスをドラッグ終了までブロックしてしまい、画像が透明になったり
 *   ドロップが検知できなかったりする問題があったため、この方式に変更している
 * - マウスを離したら`endScreenshotPreviewDrag`を呼び、もぐたと重なっていれば
 *   解析へ引き渡してもらう(重なっていなければ何も起きず、その場に留まる)
 * - 右上の「×」ボタンでプレビューを閉じる(見送る)こともできる
 */

import { X } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'

// マウスがこのピクセル数より多く動いたら「ドラッグ」とみなす
const DRAG_THRESHOLD_PX = 4

function getFilePathFromQuery(): string {
  return new URLSearchParams(window.location.search).get('filePath') ?? ''
}

export function ScreenshotPreviewApp(): JSX.Element {
  const [filePath] = useState(getFilePathFromQuery)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const dragOrigin = useRef<{ mouseX: number; mouseY: number; winX: number; winY: number } | null>(null)
  // handleWindowMouseMove/Up はイベントリスナーとして登録された時点のクロージャを
  // 使い続けるため、Reactのstate(isDragging)を直接参照すると古い値のままになる。
  // 常に最新の値を読めるよう、refでも同じ値を持っておく
  const isDraggingRef = useRef(false)

  // マウント時に一度だけ、ファイルの中身を読み込んでBlob URLを作る
  useEffect(() => {
    if (!filePath) return
    let objectUrl: string | null = null
    void window.mogulis.readFile(filePath).then((buffer) => {
      const blob = new Blob([buffer], { type: 'image/png' })
      objectUrl = URL.createObjectURL(blob)
      setPreviewUrl(objectUrl)
    })
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [filePath])

  // マウスが動くたびに、ドラッグ開始からの移動量ぶんウィンドウを実際に動かす
  const handleWindowMouseMove = (event: MouseEvent): void => {
    const origin = dragOrigin.current
    if (!origin) return
    const dx = event.screenX - origin.mouseX
    const dy = event.screenY - origin.mouseY
    if (!isDraggingRef.current && (Math.abs(dx) > DRAG_THRESHOLD_PX || Math.abs(dy) > DRAG_THRESHOLD_PX)) {
      isDraggingRef.current = true
      setIsDragging(true)
      // ドラッグが始まったことをもぐたへ伝え、ホバー時の表情に切り替えてもらう
      void window.mogulis.setScreenshotDragging(true)
    }
    void window.mogulis.moveScreenshotPreview({ x: origin.winX + dx, y: origin.winY + dy })
  }

  // マウスを離した時、ドラッグ終了をメインプロセスへ伝える
  // (もぐたと重なっていれば、そちらで解析への引き渡しが行われる)
  const handleWindowMouseUp = (): void => {
    window.removeEventListener('mousemove', handleWindowMouseMove)
    window.removeEventListener('mouseup', handleWindowMouseUp)
    dragOrigin.current = null
    if (isDraggingRef.current) void window.mogulis.setScreenshotDragging(false)
    isDraggingRef.current = false
    setIsDragging(false)
    void window.mogulis.endScreenshotPreviewDrag(filePath)
  }

  const handleMouseDown = async (event: ReactMouseEvent<HTMLImageElement>): Promise<void> => {
    if (event.button !== 0) return
    const winPosition = await window.mogulis.getScreenshotPreviewPosition()
    dragOrigin.current = {
      mouseX: event.screenX,
      mouseY: event.screenY,
      winX: winPosition.x,
      winY: winPosition.y
    }
    window.addEventListener('mousemove', handleWindowMouseMove)
    window.addEventListener('mouseup', handleWindowMouseUp)
  }

  const handleClose = (): void => {
    void window.mogulis.closeScreenshotPreview()
  }

  return (
    <div
      className={`flex h-full w-full flex-col items-center gap-2 rounded-2xl border border-primary/50 bg-surface p-3 shadow-xl transition-transform ${
        isDragging ? 'scale-105' : ''
      }`}
    >
      <div className="flex w-full items-center justify-between">
        <span className="text-xs font-medium text-muted">もぐたにドラッグしてね</span>
        <button
          type="button"
          onClick={handleClose}
          aria-label="閉じる"
          className="rounded-full p-1 text-muted transition hover:bg-background"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      {previewUrl && (
        <img
          src={previewUrl}
          alt="撮影したスクリーンショット"
          onMouseDown={(event) => void handleMouseDown(event)}
          draggable={false}
          className="h-32 w-full cursor-grab select-none rounded-xl border border-secondary/40 object-contain active:cursor-grabbing"
        />
      )}
    </div>
  )
}
