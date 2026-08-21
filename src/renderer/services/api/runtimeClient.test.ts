import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AxiosRequestConfig } from 'axios'
import type { MoguLisDesktopAPI } from '@shared/types/electron'
import { httpClient } from './client'
import { getHealth } from './healthApi'
import { getTasks } from './taskApi'
import { getGeminiApiKeyStatus } from './settingsApi'
import { retryAnalysis } from './assignmentAnalysisApi'
import { resetRuntimeApiConfigCacheForTests } from './runtimeConfig'

const requests: AxiosRequestConfig[] = []

beforeEach(() => {
  requests.length = 0
  resetRuntimeApiConfigCacheForTests()
  window.mogulis = {
    getRuntimeApiConfig: vi.fn().mockResolvedValue({
      host: '127.0.0.1',
      port: 4000,
      apiPrefix: '/api/v1',
      baseUrl: 'http://127.0.0.1:4000/api/v1'
    })
  } as unknown as MoguLisDesktopAPI
  httpClient.defaults.adapter = async (config) => {
    requests.push(config)
    return {
      data: responseFor(config.url ?? ''),
      status: 200,
      statusText: 'OK',
      headers: {},
      config
    }
  }
})

describe('runtime Axios base URL', () => {
  it('uses the Main-owned runtime URL for health, settings, task, and analysis APIs', async () => {
    await getHealth()
    await getGeminiApiKeyStatus()
    await getTasks()
    await retryAnalysis('analysis-id')

    expect(requests.map((request) => request.baseURL)).toEqual([
      'http://127.0.0.1:4000/api/v1',
      'http://127.0.0.1:4000/api/v1',
      'http://127.0.0.1:4000/api/v1',
      'http://127.0.0.1:4000/api/v1'
    ])
    expect(window.mogulis.getRuntimeApiConfig).toHaveBeenCalledTimes(1)
  })
})

function responseFor(url: string): unknown {
  if (url === '/health') {
    return { status: 'ok', version: 'test', mode: 'live', checkedAt: new Date().toISOString(), storageRecoveries: [] }
  }
  if (url === '/settings/gemini-api-key') {
    return { configured: false, maskedKey: null, updatedAt: null }
  }
  if (url === '/tasks') return { tasks: [], total: 0, page: 1, pageSize: 50 }
  return { id: 'analysis-id', status: 'completed', sourceImageUrl: '', createdAt: '', result: null, error: null }
}
