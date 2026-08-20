/**
 * このファイルは何をするファイルか:
 * 初回起動チュートリアルの見た目(実画面の上に重ねるスポットライト+もぐたの吹き出し)を
 * 描画するコンポーネントです。裏側の実画面(サイドバーや課題一覧)はそのまま操作でき、
 * その上にオーバーレイとステップの説明を重ねて表示します。
 *
 * このファイルの中でやっていること:
 * - 現在のステップの`targetId`から、`data-onboarding-id`属性を持つ実要素を探し、
 *   その位置(getBoundingClientRect)を基準にハイライトの枠と吹き出しを配置する
 * - 対象要素が無いステップ(`targetId`未指定)は、画面中央にもぐたの吹き出しだけを出す
 * - ウィンドウのリサイズ・本文エリアのスクロールがあった時に位置を再計算する
 * - 「戻る」「次へ/はじめる」「スキップ」ボタンと、進捗ドットを表示する
 * - 対象要素が画面下寄り(サイドバー下部の「設定」や右下の「＋」ボタン等)で、
 *   下に表示すると吹き出しが画面からはみ出す場合は、自動で対象要素の「上」に
 *   表示を切り替える(埋もれて見えなくなるのを防ぐ)
 */

import { ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ONBOARDING_STEPS } from './onboardingSteps'

interface OnboardingOverlayProps {
  onFinish: () => void
}

const HIGHLIGHT_PADDING = 10

export function OnboardingOverlay({ onFinish }: OnboardingOverlayProps): JSX.Element {
  const [stepIndex, setStepIndex] = useState(0)
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null)
  const step = ONBOARDING_STEPS[stepIndex]
  const isLastStep = stepIndex === ONBOARDING_STEPS.length - 1

  useEffect(() => {
    const recomputeTarget = (): void => {
      if (!step.targetId) {
        setTargetRect(null)
        return
      }
      const element = document.querySelector(`[data-onboarding-id="${step.targetId}"]`)
      setTargetRect(element ? element.getBoundingClientRect() : null)
    }

    recomputeTarget()
    window.addEventListener('resize', recomputeTarget)
    // サイドバー開閉・本文スクロールでも位置がずれるため、キャプチャフェーズで拾う
    window.addEventListener('scroll', recomputeTarget, true)
    // レイアウトが確定した直後にもう一度計算し直す(初回描画直後のズレ対策)
    const raf = requestAnimationFrame(recomputeTarget)

    return () => {
      window.removeEventListener('resize', recomputeTarget)
      window.removeEventListener('scroll', recomputeTarget, true)
      cancelAnimationFrame(raf)
    }
  }, [step.targetId])

  const goNext = (): void => {
    if (isLastStep) {
      onFinish()
      return
    }
    setStepIndex((index) => index + 1)
  }
  const goBack = (): void => setStepIndex((index) => Math.max(0, index - 1))

  // 吹き出しの位置: 対象要素があればその近く、無ければ画面中央。
  // 下に十分なスペースが無い(=画面下寄りの要素)場合は、対象要素の上側に表示を切り替える
  // (`bottom`アンカーにすることで、吹き出しの実際の高さを知らなくても
  //  画面下端からはみ出さずに上へ伸びてくれる)
  const GAP = 16
  const MIN_SPACE_BELOW = 300
  const bubblePosition = targetRect
    ? (() => {
        const spaceBelow = window.innerHeight - targetRect.bottom
        const spaceAbove = targetRect.top
        const left = Math.min(Math.max(targetRect.left, 16), window.innerWidth - 336)
        if (spaceBelow < MIN_SPACE_BELOW && spaceAbove > spaceBelow) {
          return { bottom: window.innerHeight - targetRect.top + GAP, left }
        }
        return { top: targetRect.bottom + GAP, left }
      })()
    : null

  return (
    <div className="fixed inset-0 z-[100]">
      {/* 半透明の背景(対象要素の枠はくり抜かず、枠線で強調するだけの簡易スポットライト) */}
      <div className="absolute inset-0 bg-black/45" />

      {targetRect && (
        <div
          className="pointer-events-none absolute rounded-2xl border-4 border-warning shadow-[0_0_0_4000px_rgba(0,0,0,0.45)] transition-all duration-200"
          style={{
            top: targetRect.top - HIGHLIGHT_PADDING,
            left: targetRect.left - HIGHLIGHT_PADDING,
            width: targetRect.width + HIGHLIGHT_PADDING * 2,
            height: targetRect.height + HIGHLIGHT_PADDING * 2
          }}
        />
      )}

      <div
        className={`absolute rounded-2xl border border-secondary/40 bg-surface p-5 shadow-2xl transition-all duration-200 ${
          step.screenshot ? 'w-[min(92vw,42rem)]' : 'w-80'
        } ${bubblePosition ? '' : 'left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2'}`}
        style={bubblePosition ?? undefined}
      >
        <div className="flex items-start gap-3">
          <img src={step.mascotImage} alt="もぐた" className="h-16 w-16 shrink-0 object-contain" />
          <div className="flex-1">
            <p className="text-xs font-medium text-muted">
              {stepIndex + 1} / {ONBOARDING_STEPS.length}
            </p>
            <h2 className="mt-0.5 text-base font-bold text-text-base">{step.title}</h2>
          </div>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-text-base">{step.body}</p>

        {step.screenshot && (
          <img
            src={step.screenshot}
            alt={`${step.title}の操作画面`}
            className="mt-3 max-h-[50vh] w-full rounded-xl border border-secondary/30 object-contain"
          />
        )}

        {step.externalLink && (
          <button
            type="button"
            onClick={() => void window.mogulis.openExternal(step.externalLink!.url)}
            className="mt-3 flex items-center gap-1.5 rounded-full bg-primary/10 px-4 py-1.5 text-xs font-medium text-primary transition hover:bg-primary/20"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            {step.externalLink.label}
          </button>
        )}

        {/* 進捗ドット */}
        <div className="mt-4 flex justify-center gap-1.5">
          {ONBOARDING_STEPS.map((s, index) => (
            <span
              key={s.title}
              className={`h-1.5 w-1.5 rounded-full ${index === stepIndex ? 'bg-primary' : 'bg-secondary/50'}`}
            />
          ))}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <button type="button" onClick={onFinish} className="text-xs font-medium text-muted underline">
            スキップ
          </button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={goBack}
                className="rounded-full border border-secondary/50 px-4 py-1.5 text-xs font-medium text-text-base transition hover:bg-background"
              >
                戻る
              </button>
            )}
            <button
              type="button"
              onClick={goNext}
              className="rounded-full bg-primary px-5 py-1.5 text-xs font-medium text-white transition hover:opacity-90"
            >
              {isLastStep ? 'はじめる' : '次へ'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
