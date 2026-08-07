import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mockGetHealth, MOCK_TASKS_RECOVERY_SESSION_KEY } from './healthHandlers'

beforeEach(() => {
  vi.useFakeTimers()
  window.sessionStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

async function getHealthAfterDelay() {
  const result = mockGetHealth()
  await vi.advanceTimersByTimeAsync(150)
  return result
}

describe('mock health recovery state', () => {
  it('returns no recovery by default', async () => {
    expect((await getHealthAfterDelay()).storageRecoveries).toEqual([])
  })

  it('can reproduce a safe tasks recovery notice for UI checks', async () => {
    window.sessionStorage.setItem(MOCK_TASKS_RECOVERY_SESSION_KEY, 'true')

    expect((await getHealthAfterDelay()).storageRecoveries).toEqual([
      {
        dataType: 'tasks',
        recovered: true,
        recoveredAt: expect.any(String),
        recoveryDataAvailable: true
      }
    ])
  })
})
