import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export function useElementOverflow<TElement extends HTMLElement>(
  content: unknown,
  enabled = true
): { ref: RefObject<TElement>; isOverflowing: boolean } {
  const ref = useRef<TElement>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)

  const measure = useCallback(() => {
    const element = ref.current
    if (!element) return
    setIsOverflowing(
      element.scrollHeight > element.clientHeight + 1 ||
        element.scrollWidth > element.clientWidth + 1
    )
  }, [])

  useLayoutEffect(() => {
    if (!enabled) return
    const element = ref.current
    if (!element) return

    measure()
    // 同期の計測だけだと、フォントの適用やflexの幅確定が終わる前の値を読んでしまい
    // 「はみ出していない」と誤判定することがある。行数を固定するline-clamp/truncateを
    // 当てた要素は、はみ出してもボックスサイズが変わらないためResizeObserverが
    // 再発火せず、その誤判定が直らないまま折りたたみボタンが出なくなる。
    // 次のフレームでもう一度測り直して取りこぼしを防ぐ。
    const frame = requestAnimationFrame(measure)
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [content, enabled, measure])

  return { ref, isOverflowing }
}
