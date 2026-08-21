/**
 * このファイルは何をするファイルか:
 * マスコットの頭上に一時的に表示する「吹き出し」の見た目を作るコンポーネントです。
 * 「もぐもぐ…解析するね！」のような一言メッセージを表示するために使われます。
 *
 * このファイルの中でやっていること:
 * - 受け取ったメッセージ文字列を、吹き出し風の丸い枠に表示する
 * - 吹き出しの下側に、三角形のような「しっぽ」部分をCSSの回転四角形で表現する
 * - タスク状況を知らせるセリフは、緊急度に応じて吹き出しの色を変える
 *   (`variant='urgent'`: 締切24時間以内でまだ間に合うタスクの念押し→赤系(danger)、
 *    `variant='notice'`: それ以外のタスク状況(期限切れ・24時間より先の締切・完了数等)→ピンク系(notice))
 *   なでた時の返事等、タスクと関係ない通常のセリフ(`variant='default'`)は白のまま
 */

export type SpeechBubbleVariant = 'default' | 'urgent' | 'notice'

interface SpeechBubbleProps {
  message: string
  variant?: SpeechBubbleVariant
}

const VARIANT_CLASS: Record<SpeechBubbleVariant, string> = {
  default: 'bg-surface text-text-base',
  urgent: 'bg-danger text-white',
  notice: 'bg-notice text-white'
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
          VARIANT_CLASS[variant].split(' ')[0]
        }`}
      />
    </div>
  )
}
