import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMascotStore } from '@renderer/stores/mascotStore'

const mascotApi = vi.hoisted(() => ({
  fetchMascotTaskCount: vi.fn(),
  fetchNearestUpcomingDeadline: vi.fn()
}))

vi.mock('./mascotApi', () => mascotApi)

import { useMascotTaskTier, type MascotTaskTier } from './useMascotTaskTier'

const desktop = {
  onDataChanged: vi.fn(() => vi.fn()),
  resizeMascotWindow: vi.fn().mockResolvedValue(undefined)
}

beforeEach(() => {
  vi.clearAllMocks()
  useMascotStore.setState({ chatterEnabled: false })
  mascotApi.fetchNearestUpcomingDeadline.mockResolvedValue(null)
  Object.defineProperty(window, 'mogulis', {
    configurable: true,
    value: desktop as unknown as Window['mogulis']
  })
})

describe('useMascotTaskTier while chatter is OFF', () => {
  it.each<[number, number, MascotTaskTier]>([
    [0, 0, 'task0'],
    [2, 0, 'task1to3'],
    [4, 0, 'task4plus'],
    [2, 1, 'overdue']
  ])('keeps fetching and updates the expression tier to %s/%s => %s', async (
    upcomingCount,
    dueSoonCount,
    expectedTier
  ) => {
    mascotApi.fetchMascotTaskCount.mockImplementation((filter: string) =>
      Promise.resolve(filter === 'upcoming' ? upcomingCount : dueSoonCount)
    )

    const { result } = renderHook(() => useMascotTaskTier())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })

    expect(useMascotStore.getState().chatterEnabled).toBe(false)
    expect(mascotApi.fetchMascotTaskCount).toHaveBeenCalledWith('upcoming')
    expect(mascotApi.fetchMascotTaskCount).toHaveBeenCalledWith('dueSoon')
    expect(result.current).toBe(expectedTier)
    expect(desktop.resizeMascotWindow).toHaveBeenLastCalledWith(expectedTier)
  })
})
