import { ApiError as GoogleApiError, GoogleGenAI } from '@google/genai'
import type { Part } from '@google/genai'
import type { AnalysisInput } from './analysisInput'

export const GEMINI_MODEL = 'gemini-3.6-flash'
export const GEMINI_TIMEOUT_MS = 90_000

export type GeminiClientErrorKind =
  | 'invalid_key'
  | 'rate_limited'
  | 'timeout'
  | 'service_unavailable'
  | 'request_failed'
  | 'invalid_response'

export class GeminiClientError extends Error {
  constructor(readonly kind: GeminiClientErrorKind, options?: ErrorOptions) {
    super('Gemini request failed', options)
    this.name = 'GeminiClientError'
  }
}

export interface GenerateAssignmentRequest {
  apiKey: string
  input: AnalysisInput
  prompt: string
  responseJsonSchema: unknown
}

export interface GeminiAnalysisClient {
  generateAssignment(request: GenerateAssignmentRequest): Promise<string>
}

export class GoogleGeminiAnalysisClient implements GeminiAnalysisClient {
  async generateAssignment(request: GenerateAssignmentRequest): Promise<string> {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS)
    try {
      const client = new GoogleGenAI({ apiKey: request.apiKey })
      const response = await client.models.generateContent({
        model: GEMINI_MODEL,
        contents: [
          {
            role: 'user',
            parts: buildGeminiInputParts(request.input)
          }
        ],
        config: {
          systemInstruction: request.prompt,
          responseMimeType: 'application/json',
          responseJsonSchema: request.responseJsonSchema,
          abortSignal: controller.signal,
          httpOptions: {
            timeout: GEMINI_TIMEOUT_MS,
            retryOptions: { attempts: 1 }
          }
        }
      })
      const text = response.text
      if (!text) throw new GeminiClientError('invalid_response')
      return text
    } catch (error) {
      if (error instanceof GeminiClientError) throw error
      throw classifyGeminiError(error, controller.signal.aborted)
    } finally {
      clearTimeout(timeout)
    }
  }
}

export function buildGeminiInputParts(input: AnalysisInput): Part[] {
  if (input.kind === 'text') return [{ text: input.text }]
  return [
    {
      inlineData: {
        data: input.data.toString('base64'),
        mimeType: input.mimeType
      }
    }
  ]
}

function classifyGeminiError(error: unknown, aborted: boolean): GeminiClientError {
  if (aborted || (error instanceof Error && /timeout|abort/i.test(error.name))) {
    return new GeminiClientError('timeout', { cause: error })
  }
  const status = error instanceof GoogleApiError ? error.status : readStatus(error)
  const message = error instanceof Error ? error.message : ''
  if (status === 401 || status === 403 || (status === 400 && /api key/i.test(message))) {
    return new GeminiClientError('invalid_key', { cause: error })
  }
  if (status === 408) return new GeminiClientError('timeout', { cause: error })
  if (status === 429) return new GeminiClientError('rate_limited', { cause: error })
  if (status !== undefined && [500, 502, 503, 504].includes(status)) {
    return new GeminiClientError('service_unavailable', { cause: error })
  }
  return new GeminiClientError('request_failed', { cause: error })
}

function readStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null || !('status' in error)) return undefined
  return typeof error.status === 'number' ? error.status : undefined
}
