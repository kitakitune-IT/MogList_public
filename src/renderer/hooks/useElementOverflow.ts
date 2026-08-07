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
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [content, enabled, measure])

  return { ref, isOverflowing }
}
