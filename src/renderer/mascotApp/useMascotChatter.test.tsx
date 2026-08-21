import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mascotApi = vi.hoisted(() => ({
  fetchMascotJson: vi.fn()
}))

vi.mock('./mascotApi', () => mascotApi)

import { pickTaskPhrase, useMascotChatter, type TaskFacts } from './useMascotChatter'

async function flushPromises(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  mascotApi.fetchMascotJson.mockReset().mockResolvedValue({
    total: 1,
    tasks: [{ title: 'レポート', deadline: '2030-08-01T00:00:00.000Z' }]
  })
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useMascotChatter', () => {
  it('starts neither a timer nor a chatter API request while OFF', () => {
    const showBubble = vi.fn()
    renderHook(() => useMascotChatter(showBubble, false))

    expect(mascotApi.fetchMascotJson).not.toHaveBeenCalled()
    expect(showBubble).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('aborts an in-flight request and discards its late response when switched OFF', async () => {
    let resolveRequest: (value: { total: number; tasks: never[] }) => void = () => undefined
    const pendingRequest = new Promise<{ total: number; tasks: never[] }>((resolve) => {
      resolveRequest = resolve
    })
    mascotApi.fetchMascotJson.mockReturnValue(pendingRequest)
    const showBubble = vi.fn()
    const { rerender } = renderHook(
      ({ enabled }) => useMascotChatter(showBubble, enabled),
      { initialProps: { enabled: true } }
    )

    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(7)
    const signal = mascotApi.fetchMascotJson.mock.calls[0]?.[1] as AbortSignal
    expect(signal.aborted).toBe(false)

    rerender({ enabled: false })
    expect(signal.aborted).toBe(true)
    expect(vi.getTimerCount()).toBe(0)

    resolveRequest({ total: 0, tasks: [] })
    await flushPromises()
    expect(showBubble).not.toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('restarts once after OFF to ON and never double-registers timers across repeated toggles', async () => {
    const showBubble = vi.fn()
    const { rerender } = renderHook(
      ({ enabled }) => useMascotChatter(showBubble, enabled),
      { initialProps: { enabled: false } }
    )

    rerender({ enabled: true })
    await flushPromises()
    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(7)
    expect(showBubble).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(1)

    rerender({ enabled: false })
    expect(vi.getTimerCount()).toBe(0)
    rerender({ enabled: true })
    await flushPromises()
    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(14)
    expect(vi.getTimerCount()).toBe(1)

    rerender({ enabled: false })
    rerender({ enabled: true })
    await flushPromises()
    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(21)
    expect(vi.getTimerCount()).toBe(1)
  })

  it('continues the normal task and flourish schedule while ON', async () => {
    const showBubble = vi.fn()
    renderHook(() => useMascotChatter(showBubble, true))
    await flushPromises()
    expect(showBubble).toHaveBeenCalledTimes(1)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000)
    })
    expect(showBubble).toHaveBeenCalledTimes(2)
    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(7)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000)
    })
    expect(mascotApi.fetchMascotJson).toHaveBeenCalledTimes(14)
    expect(vi.getTimerCount()).toBe(1)
  })
})

const baseFacts: TaskFacts = {
  nearestTask: { title: 'レポート課題', deadline: '2026-08-23T23:59:00+09:00' },
  incompleteCount: 3,
  overdueCount: 1,
  dueSoonCount: 0,
  todayCount: 1,
  thisWeekCount: 2,
  completedCount: 13
}

/** Math.randomを一様に振って、リマインドが選ばれる割合を数える */
function urgentRatio(facts: TaskFacts, samples = 1000): number {
  let counter = 0
  const random = vi.spyOn(Math, 'random').mockImplementation(() => (counter++ % 100) / 100)
  const picks = Array.from({ length: samples }, () => pickTaskPhrase(facts))
  random.mockRestore()
  return picks.filter((phrase) => phrase.variant === 'urgent').length / samples
}

describe('pickTaskPhrase', () => {
  it('picks the 24-hour reminder for about half of the task-status phrases', () => {
    // タスク状況フェーズの約半分 = 全コメントの約4回に1回
    const ratio = urgentRatio({ ...baseFacts, dueSoonCount: 1 })

    expect(ratio).toBeGreaterThan(0.4)
    expect(ratio).toBeLessThan(0.6)
  })

  it('keeps the reminder frequency even when few other facts are available', () => {
    // 以前は言い回しの数だけで頻度が決まっていたため、他の事実が増えるほど
    // リマインドが埋もれていた。事実を減らしても割合が保たれることを確認する
    const ratio = urgentRatio({
      nearestTask: baseFacts.nearestTask,
      incompleteCount: 1,
      overdueCount: 0,
      dueSoonCount: 1,
      todayCount: 0,
      thisWeekCount: 0,
      completedCount: 0
    })

    expect(ratio).toBeGreaterThan(0.4)
    expect(ratio).toBeLessThan(0.6)
  })

  it('never mentions the 24-hour reminder when nothing is due that soon', () => {
    let counter = 0
    vi.spyOn(Math, 'random').mockImplementation(() => (counter++ % 100) / 100)

    const picks = Array.from({ length: 200 }, () => pickTaskPhrase(baseFacts))

    expect(picks.some((phrase) => phrase.variant === 'urgent')).toBe(false)
    expect(picks.some((phrase) => phrase.message.includes('24時間以内'))).toBe(false)
  })

  it('reports the completed count in the plain white bubble', () => {
    const phrase = pickTaskPhrase({
      nearestTask: null,
      incompleteCount: null,
      overdueCount: 0,
      dueSoonCount: 0,
      todayCount: 0,
      thisWeekCount: 0,
      completedCount: 13
    })

    expect(phrase.message).toBe('これまでに13個のタスクを終わらせたね、えらい！')
    expect(phrase.variant).toBe('default')
  })
})
