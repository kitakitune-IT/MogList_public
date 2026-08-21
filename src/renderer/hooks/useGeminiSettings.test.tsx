import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GeminiApiKeyStatus } from '@shared/types/api'
import { queryKeys } from './queryKeys'

const api = vi.hoisted(() => ({
  deleteGeminiApiKey: vi.fn(),
  getGeminiApiKeyStatus: vi.fn(),
  saveGeminiApiKey: vi.fn(),
  getApiPortSettings: vi.fn(),
  saveApiPort: vi.fn(),
  resetApiPort: vi.fn()
}))

vi.mock('@renderer/services/api/settingsApi', () => api)

import {
  useDeleteGeminiApiKey,
  useApiPortSettings,
  useGeminiSettings,
  useResetApiPort,
  useSaveApiPort,
  useSaveGeminiApiKey
} from './useGeminiSettings'

const unconfiguredStatus: GeminiApiKeyStatus = {
  configured: false,
  maskedKey: null,
  updatedAt: null
}
const configuredStatus: GeminiApiKeyStatus = {
  configured: true,
  maskedKey: '••••••••7890',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

beforeEach(() => {
  vi.clearAllMocks()
})

function createHarness(): {
  queryClient: QueryClient
  wrapper: ({ children }: { children: ReactNode }) => JSX.Element
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  })
  const wrapper = ({ children }: { children: ReactNode }): JSX.Element =>
    createElement(QueryClientProvider, { client: queryClient }, children)
  return { queryClient, wrapper }
}

describe('Gemini settings hooks', () => {
  it('loads the configured status', async () => {
    api.getGeminiApiKeyStatus.mockResolvedValue(configuredStatus)
    const { wrapper } = createHarness()
    const { result } = renderHook(() => useGeminiSettings(), { wrapper })

    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toEqual(configuredStatus)
  })

  it('stores only the masked response in query cache after saving', async () => {
    api.saveGeminiApiKey.mockResolvedValue(configuredStatus)
    const { queryClient, wrapper } = createHarness()
    const { result } = renderHook(() => useSaveGeminiApiKey(), { wrapper })

    await act(async () => {
      await result.current.save('test-key-value-1234567890')
    })

    expect(queryClient.getQueryData(queryKeys.geminiApiKeySettings())).toEqual(
      configuredStatus
    )
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0)
  })

  it('updates the cache to unconfigured after deletion', async () => {
    api.deleteGeminiApiKey.mockResolvedValue(undefined)
    const { queryClient, wrapper } = createHarness()
    queryClient.setQueryData(queryKeys.geminiApiKeySettings(), configuredStatus)
    const { result } = renderHook(() => useDeleteGeminiApiKey(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync()
    })

    expect(queryClient.getQueryData(queryKeys.geminiApiKeySettings())).toEqual(
      unconfiguredStatus
    )
  })

  it('exposes an error state when saving fails', async () => {
    const error = new Error('save failed')
    api.saveGeminiApiKey.mockRejectedValue(error)
    const { wrapper } = createHarness()
    const { result } = renderHook(() => useSaveGeminiApiKey(), { wrapper })

    await act(async () => {
      await expect(result.current.save('test-key-value-1234567890')).rejects.toBe(error)
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBe(error)
  })
})

describe('API port settings hooks', () => {
  it('loads, saves, and resets the cached API port setting', async () => {
    api.getApiPortSettings.mockResolvedValue({ apiPort: 3000 })
    api.saveApiPort.mockResolvedValue({ apiPort: 4000 })
    api.resetApiPort.mockResolvedValue({ apiPort: 3000 })
    const { queryClient, wrapper } = createHarness()
    const query = renderHook(() => useApiPortSettings(), { wrapper })
    await waitFor(() => expect(query.result.current.data).toEqual({ apiPort: 3000 }))

    const save = renderHook(() => useSaveApiPort(), { wrapper })
    await act(async () => { await save.result.current.mutateAsync(4000) })
    expect(queryClient.getQueryData(queryKeys.apiPortSettings())).toEqual({ apiPort: 4000 })

    const reset = renderHook(() => useResetApiPort(), { wrapper })
    await act(async () => { await reset.result.current.mutateAsync() })
    expect(queryClient.getQueryData(queryKeys.apiPortSettings())).toEqual({ apiPort: 3000 })
  })
})

