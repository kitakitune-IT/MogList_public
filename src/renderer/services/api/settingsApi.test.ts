import { beforeEach, describe, expect, it, vi } from 'vitest'

const httpClient = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  delete: vi.fn()
}))

vi.mock('./client', () => ({ httpClient }))

import {
  deleteGeminiApiKey,
  getGeminiApiKeyStatus,
  saveGeminiApiKey
} from './settingsApi'
import { getApiPortSettings, resetApiPort, saveApiPort } from './settingsApi'

const configuredStatus = {
  configured: true,
  maskedKey: '••••••••7890',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('Gemini settings API client', () => {
  it('gets only the masked configuration status', async () => {
    httpClient.get.mockResolvedValue({ data: configuredStatus })

    await expect(getGeminiApiKeyStatus()).resolves.toEqual(configuredStatus)
    expect(httpClient.get).toHaveBeenCalledWith('/settings/gemini-api-key')
  })

  it('puts the entered key and returns only the masked status', async () => {
    httpClient.put.mockResolvedValue({ data: configuredStatus })

    await expect(saveGeminiApiKey('test-key-value-1234567890')).resolves.toEqual(
      configuredStatus
    )
    expect(httpClient.put).toHaveBeenCalledWith('/settings/gemini-api-key', {
      apiKey: 'test-key-value-1234567890'
    })
  })

  it('deletes the saved key', async () => {
    httpClient.delete.mockResolvedValue({})

    await expect(deleteGeminiApiKey()).resolves.toBeUndefined()
    expect(httpClient.delete).toHaveBeenCalledWith('/settings/gemini-api-key')
  })

  it('normalizes API failures', async () => {
    httpClient.put.mockRejectedValue(new Error('request failed'))

    await expect(saveGeminiApiKey('test-key-value-1234567890')).rejects.toEqual(
      expect.objectContaining({ code: 'UNKNOWN_ERROR' })
    )
  })
})

describe('API port settings client', () => {
  it('reads and saves the runtime port setting through the shared client', async () => {
    httpClient.get.mockResolvedValue({ data: { apiPort: 3000 } })
    httpClient.put.mockResolvedValue({ data: { apiPort: 4000 } })
    await expect(getApiPortSettings()).resolves.toEqual({ apiPort: 3000 })
    await expect(saveApiPort(4000)).resolves.toEqual({ apiPort: 4000 })
    expect(httpClient.get).toHaveBeenCalledWith('/settings/api-port')
    expect(httpClient.put).toHaveBeenCalledWith('/settings/api-port', { apiPort: 4000 })
  })

  it('resets only the API port', async () => {
    httpClient.post.mockResolvedValue({ data: { apiPort: 3000 } })
    await expect(resetApiPort()).resolves.toEqual({ apiPort: 3000 })
    expect(httpClient.post).toHaveBeenCalledWith('/settings/api-port/reset')
  })
})

