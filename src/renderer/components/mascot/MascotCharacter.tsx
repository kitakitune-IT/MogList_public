/**
 * このファイルは何をするファイルか:
 * マスコットキャラクター(もぐた)の画像そのものを表示するコンポーネントです。
 * 状態(state)に応じて、CSSアニメーションのクラス名を切り替えます。
 *
 * このファイルの中でやっていること:
 * - 状態ごとに適用するTailwindのアニメーションクラス名を対応表として定義する
 * - 表示する画像は基本的に`imageSrc`(親が計算した、タスク状況込みの画像)を使う。
 *   指定が無ければ`assets/mascot/index.ts`の状態別デフォルト画像にフォールバックする
 * - マウスダウン/ホバーイベントを親コンポーネントへそのまま伝える
 *   (クリック/ドラッグ判定・ホバー状態の管理は親が行う)
 */

import type { MouseEvent } from 'react'
import { MASCOT_IMAGES } from '@renderer/assets/mascot'
import type { MascotState } from '@renderer/stores/mascotStore'

// マスコットの状態ごとに適用するCSSアニメーションのクラス名
const STATE_ANIMATION_CLASS: Record<MascotState, string> = {
  idle: 'animate-mascot-idle', // ゆっくり上下に動く
  'drag-over': 'scale-110', // 画像がドラッグされてきたら少し拡大する
  capturing: 'animate-mascot-thinking', // スクショの範囲選択待ち。薄く点滅させる
  eating: 'animate-mascot-eating', // もぐもぐ動く
  thinking: 'animate-mascot-thinking', // 薄く点滅して「解析中」を表現する
  success: 'animate-mascot-success', // 嬉しそうに揺れる
  error: 'animate-mascot-error' // 左右に小刻みに揺れる(困った表現)
}

interface MascotCharacterProps {
  state: MascotState
  imageSrc?: string
  onMouseDown?: (event: MouseEvent) => void
  onMouseEnter?: () => void
  onMouseLeave?: () => void
}

export function MascotCharacter({
  state,
  imageSrc,
  onMouseDown,
  onMouseEnter,
  onMouseLeave
}: MascotCharacterProps): JSX.Element {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="もぐた"
      onMouseDown={onMouseDown}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      className={`h-full w-full origin-bottom cursor-pointer select-none transition-transform duration-200 ${STATE_ANIMATION_CLASS[state]}`}
    >
      <img
        src={imageSrc ?? MASCOT_IMAGES[state]}
        alt="もぐた"
        draggable={false}
        className="h-full w-full object-contain drop-shadow-lg"
      />
    </div>
  )
}
