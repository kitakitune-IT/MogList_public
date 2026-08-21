/**
 * このファイルは何をするファイルか:
 * マスコットをクリックした時に表示される、ポップアップメニュー
 * (「スクショ」「テキスト」「PDF」「タスク確認」「おしゃべり切替」「しまう」)の
 * 見た目を作るコンポーネントです。
 *
 * このファイルの中でやっていること:
 * - 6つの操作ボタンを描画する
 * - ボタンが押されたら、親から渡された関数(onScreenshot/onCheckTasks/onMinimize)を
 *   呼び出すだけで、実際の処理自体はこのファイルでは行わない
 */

import {
  Camera,
  FileText,
  ListChecks,
  MessageCircle,
  MessageCircleOff,
  Minimize2,
  Type
} from 'lucide-react'

interface MascotMenuProps {
  onScreenshot: () => void
  onText: () => void
  onPdf: () => void
  onCheckTasks: () => void
  chatterEnabled: boolean
  onToggleChatter: () => void
  onMinimize: () => void
}

export function MascotMenu({
  onScreenshot,
  onText,
  onPdf,
  onCheckTasks,
  chatterEnabled,
  onToggleChatter,
  onMinimize
}: MascotMenuProps): JSX.Element {
  return (
    <div className="absolute bottom-full right-0 mb-2 w-40 overflow-hidden rounded-2xl border border-secondary/60 bg-surface shadow-xl">
      <button
        type="button"
        onClick={onScreenshot}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        <Camera className="h-4 w-4 text-primary" />
        スクショ
      </button>
      <div className="h-px bg-secondary/40" />
      <button
        type="button"
        onClick={onText}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        <Type className="h-4 w-4 text-primary" />
        テキスト
      </button>
      <div className="h-px bg-secondary/40" />
      <button
        type="button"
        onClick={onPdf}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        <FileText className="h-4 w-4 text-primary" />
        PDF
      </button>
      <div className="h-px bg-secondary/40" />
      <button
        type="button"
        onClick={onCheckTasks}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        <ListChecks className="h-4 w-4 text-primary" />
        タスク確認
      </button>
      <div className="h-px bg-secondary/40" />
      <button
        type="button"
        onClick={onToggleChatter}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        {chatterEnabled ? (
          <MessageCircleOff className="h-4 w-4 text-primary" />
        ) : (
          <MessageCircle className="h-4 w-4 text-primary" />
        )}
        {chatterEnabled ? 'おしゃべり停止' : 'おしゃべり再開'}
      </button>
      <div className="h-px bg-secondary/40" />
      <button
        type="button"
        onClick={onMinimize}
        className="flex w-full items-center gap-2 px-4 py-3 text-left text-sm text-text-base transition hover:bg-background"
      >
        <Minimize2 className="h-4 w-4 text-primary" />
        しまう
      </button>
    </div>
  )
}
