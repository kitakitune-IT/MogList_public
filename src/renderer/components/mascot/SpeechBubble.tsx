/**
 * このファイルは何をするファイルか:
 * マスコットの頭上に一時的に表示する「吹き出し」の見た目を作るコンポーネントです。
 * 「もぐもぐ…解析するね！」のような一言メッセージを表示するために使われます。
 *
 * このファイルの中でやっていること:
 * - 受け取ったメッセージ文字列を、吹き出し風の丸い枠に表示する
 * - 吹き出しの下側に、三角形のような「しっぽ」部分をCSSの回転四角形で表現する
 * - `variant='task'`の時は、タスク状況を知らせるセリフだと一目でわかるよう
 *   吹き出しを赤系(danger)の色にする(なでた時の返事等、通常のセリフは白のまま)
 */

export type SpeechBubbleVariant = 'default' | 'task'

interface SpeechBubbleProps {
  message: string
  variant?: SpeechBubbleVariant
}

const VARIANT_CLASS: Record<SpeechBubbleVariant, string> = {
  default: 'bg-surface text-text-base',
  task: 'bg-danger text-white'
}

export function SpeechBubble({ message, variant = 'default' }: SpeechBubbleProps): JSX.Element {
  return (
    <div
      className={`absolute -top-2 left-1/2 w-max max-w-[160px] -translate-x-1/2 -translate-y-full rounded-2xl px-3 py-1.5 text-center text-xs leading-snug shadow-lg ${VARIANT_CLASS[variant]}`}
    >
      {message}
      {/* 吹き出しの「しっぽ」。正方形を45度回転させて三角形風に見せている */}
      <div
        className={`absolute left-1/2 top-full h-2 w-2 -translate-x-1/2 -translate-y-1/2 rotate-45 ${
          variant === 'task' ? 'bg-danger' : 'bg-surface'
        }`}
      />
    </div>
  )
}
