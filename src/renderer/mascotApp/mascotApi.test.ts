import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MoguLisDesktopAPI } from '@shared/types/electron'
import { resetRuntimeApiConfigCacheForTests } from '@renderer/services/api/runtimeConfig'
import { fetchMascotJson, fetchMascotTaskCount, fetchNearestIncompleteDeadline } from './mascotApi'

beforeEach(() => {
  resetRuntimeApiConfigCacheForTests()
  window.mogulis = {
    getRuntimeApiConfig: vi.fn().mockResolvedValue({
      host: '127.0.0.1',
      port: 4000,
      apiPrefix: '/api/v1',
      baseUrl: 'http://127.0.0.1:4000/api/v1'
    })
  } as unknown as MoguLisDesktopAPI
})

describe('mascot runtime API', () => {
  it('uses the Main-owned runtime URL for task count and chatter/deadline requests', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({ total: 4 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ tasks: [{ deadline: '2030-08-01T00:00:00.000Z' }] }), { status: 200 }))

    await expect(fetchMascotTaskCount('incomplete')).resolves.toBe(4)
    await expect(fetchNearestIncompleteDeadline()).resolves.toBe('2030-08-01T00:00:00.000Z')
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      'http://127.0.0.1:4000/api/v1/tasks?filter=incomplete&pageSize=1'
    )
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      'http://127.0.0.1:4000/api/v1/tasks?filter=incomplete&sort=deadlineAsc&pageSize=1'
    )
    fetchMock.mockRestore()
  })

  it('passes an abort signal to chatter requests without changing the runtime URL', async () => {
    const controller = new AbortController()
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ total: 2 }), { status: 200 })
    )

    await expect(
      fetchMascotJson<{ total: number }>('/tasks?filter=today&pageSize=1', controller.signal)
    ).resolves.toEqual({ total: 2 })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:4000/api/v1/tasks?filter=today&pageSize=1',
      { signal: controller.signal }
    )
    fetchMock.mockRestore()
  })
})
