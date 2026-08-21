import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mascotApi = vi.hoisted(() => ({
  fetchMascotJson: vi.fn()
}))

vi.mock('./mascotApi', () => mascotApi)

import { useMascotChatter } from './useMascotChatter'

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
