import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignmentAnalysis } from '@shared/types/api'

const dependencies = vi.hoisted(() => ({
  mode: { useMockApi: false },
  httpClient: { post: vi.fn() },
  mocks: { analyze: vi.fn(), retry: vi.fn() }
}))

vi.mock('./client', () => ({
  get USE_MOCK_API() { return dependencies.mode.useMockApi },
  httpClient: dependencies.httpClient
}))
vi.mock('@renderer/mocks/handlers/assignmentAnalysisHandlers', () => ({
  mockAnalyzeAssignment: dependencies.mocks.analyze,
  mockRetryAnalysis: dependencies.mocks.retry
}))

import {
  ANALYSIS_REQUEST_TIMEOUT_MS,
  analyzeAssignment,
  analyzeAssignmentImage,
  retryAnalysis
} from './assignmentAnalysisApi'

const analysis: AssignmentAnalysis = {
  id: 'e767515c-e805-4654-a844-c2c9e94ee8d8', status: 'completed', sourceImageUrl: 'http://127.0.0.1/image',
  createdAt: '2030-08-01T00:00:00.000Z', result: null, error: null
}

beforeEach(() => {
  dependencies.mode.useMockApi = false
  vi.clearAllMocks()
})

describe('assignment analysis API client', () => {
  it('sends the existing image field with an analysis-only 90 second timeout', async () => {
    dependencies.httpClient.post.mockResolvedValue({ data: analysis })
    const file = new File(['image'], 'assignment.png', { type: 'image/png' })
    await expect(analyzeAssignmentImage(file)).resolves.toEqual(analysis)
    const [url, body, config] = dependencies.httpClient.post.mock.calls[0]
    expect(url).toBe('/assignment-analyses')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('image')).toBe(file)
    expect(config).toEqual({ timeout: ANALYSIS_REQUEST_TIMEOUT_MS })
    expect(config.headers).toBeUndefined()
  })

  it('sends a PDF as the multipart file field without manually setting a boundary', async () => {
    dependencies.httpClient.post.mockResolvedValue({ data: analysis })
    const file = new File(['%PDF-1.7\n日本語'], '課題.pdf', { type: 'application/pdf' })
    await analyzeAssignment({ kind: 'pdf', file })
    const [url, body, config] = dependencies.httpClient.post.mock.calls[0]
    expect(url).toBe('/assignment-analyses')
    expect(body).toBeInstanceOf(FormData)
    expect(body.get('file')).toBe(file)
    expect(body.get('image')).toBeNull()
    expect((body.get('file') as File).type).toBe('application/pdf')
    expect(config).toEqual({ timeout: ANALYSIS_REQUEST_TIMEOUT_MS })
    expect(config.headers).toBeUndefined()
  })

  it('sends text as application/json while preserving Japanese, full-width text, and newlines', async () => {
    dependencies.httpClient.post.mockResolvedValue({ data: analysis })
    const text = '情報セキュリティ演習\n提出期限：８月８日 ２３：５９'
    await analyzeAssignment({ kind: 'text', text })
    expect(dependencies.httpClient.post).toHaveBeenCalledWith(
      '/assignment-analyses',
      { text },
      {
        timeout: ANALYSIS_REQUEST_TIMEOUT_MS,
        headers: { 'Content-Type': 'application/json' }
      }
    )
  })

  it('retries the exact analysis ID with the analysis-only timeout', async () => {
    dependencies.httpClient.post.mockResolvedValue({ data: analysis })
    await retryAnalysis(analysis.id)
    expect(dependencies.httpClient.post).toHaveBeenCalledWith(
      `/assignment-analyses/${analysis.id}/retry`, undefined,
      { timeout: ANALYSIS_REQUEST_TIMEOUT_MS }
    )
  })

  it('maps real API failures to ApiError', async () => {
    dependencies.httpClient.post.mockRejectedValue(new Error('request failed'))
    await expect(retryAnalysis(analysis.id)).rejects.toEqual(expect.objectContaining({ code: 'UNKNOWN_ERROR' }))
  })

  it('preserves backend status errors and error codes through Axios conversion', async () => {
    dependencies.httpClient.post.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          error: {
            code: 'API_KEY_NOT_CONFIGURED',
            message: 'Gemini APIキーが設定されていません。'
          }
        }
      }
    })

    await expect(retryAnalysis(analysis.id)).rejects.toEqual(
      expect.objectContaining({
        code: 'API_KEY_NOT_CONFIGURED',
        message: 'Gemini APIキーが設定されていません。'
      })
    )
  })

  it('preserves the mock/real switch without making Axios calls in mock mode', async () => {
    dependencies.mode.useMockApi = true
    dependencies.mocks.analyze.mockResolvedValue(analysis)
    dependencies.mocks.retry.mockResolvedValue(analysis)
    const file = new File(['image'], 'assignment.png', { type: 'image/png' })
    await analyzeAssignmentImage(file)
    await retryAnalysis(analysis.id)
    expect(dependencies.mocks.analyze).toHaveBeenCalledWith({ kind: 'image', file })
    expect(dependencies.mocks.retry).toHaveBeenCalledWith(analysis.id)
    expect(dependencies.httpClient.post).not.toHaveBeenCalled()
  })
})
