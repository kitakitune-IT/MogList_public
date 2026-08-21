import { randomUUID } from 'node:crypto'
import {
  ApiError,
  type ApiErrorInfo,
  type AssignmentAnalysis,
  type AssignmentAnalysisResult
} from '@shared/types/api'
import { buildAssignmentAnalysisPrompt } from '../prompts/assignmentAnalysisPrompt'
import { AnalysisRepository } from '../repositories/analysisRepository'
import {
  GEMINI_ASSIGNMENT_JSON_SCHEMA,
  geminiAssignmentOutputSchema,
  type AnalysisRecord
} from '../schemas/assignmentAnalysisSchema'
import {
  AnalysisImageStore,
  type SupportedImageMimeType
} from '../storage/analysisImageStore'
import { AtomicJsonStoreError } from '../storage/atomicJsonStore'
import type { GeminiApiKeyProvider } from './geminiApiKeyProvider'
import {
  GeminiClientError,
  type GeminiAnalysisClient
} from './geminiAnalysisClient'
import {
  analysisInputMimeType,
  type AnalysisInput,
  type AnalysisInputKind,
  type StoredAnalysisMimeType
} from './analysisInput'
import { normalizeDeadline } from './deadlineNormalizer'

export class AssignmentAnalysisService {
  constructor(
    private readonly repository: AnalysisRepository,
    private readonly imageStore: AnalysisImageStore,
    private readonly apiKeyProvider: GeminiApiKeyProvider,
    private readonly geminiClient: GeminiAnalysisClient,
    private readonly apiBaseUrl: string,
    private readonly now: () => Date = () => new Date()
  ) {}

  async analyze(input: AnalysisInput): Promise<AssignmentAnalysis> {
    const id = randomUUID()
    const createdAt = this.now().toISOString()
    const imageFileName = await this.imageStore.save(id, input)
    const record: AnalysisRecord = {
      id,
      imageFileName,
      sourceKind: input.kind,
      mimeType: analysisInputMimeType(input),
      createdAt,
      updatedAt: createdAt,
      status: 'processing',
      result: null,
      error: null
    }
    await this.repository.insert(record)
    return this.runAnalysis(record, input)
  }

  async retry(analysisId: string): Promise<AssignmentAnalysis> {
    const existing = await this.repository.findById(analysisId)
    if (!existing) {
      throw new ApiError({ code: 'NOT_FOUND', message: '解析結果が見つかりませんでした。' })
    }
    const input = await this.readStoredInput(existing)
    const processing = await this.repository.update(analysisId, (record) => ({
      ...record,
      updatedAt: this.now().toISOString(),
      status: 'processing',
      result: null,
      error: null
    }))
    if (!processing) {
      throw new ApiError({ code: 'NOT_FOUND', message: '解析結果が見つかりませんでした。' })
    }
    return this.runAnalysis(processing, input)
  }

  async getImage(analysisId: string): Promise<{ data: Buffer; mimeType: SupportedImageMimeType }> {
    const record = await this.repository.findById(analysisId)
    if (!record || sourceKind(record) !== 'image') {
      throw new ApiError({ code: 'NOT_FOUND', message: '解析画像が見つかりませんでした。' })
    }
    return {
      data: await this.imageStore.read('image', record.imageFileName),
      mimeType: record.mimeType as SupportedImageMimeType
    }
  }

  async getSource(analysisId: string): Promise<{ data: Buffer; mimeType: StoredAnalysisMimeType }> {
    const record = await this.repository.findById(analysisId)
    if (!record) {
      throw new ApiError({ code: 'NOT_FOUND', message: '解析元データが見つかりませんでした。' })
    }
    const kind = sourceKind(record)
    return {
      data: await this.imageStore.read(kind, record.imageFileName),
      mimeType: record.mimeType
    }
  }

  private async readStoredInput(record: AnalysisRecord): Promise<AnalysisInput> {
    const kind = sourceKind(record)
    const data = await this.imageStore.read(kind, record.imageFileName)
    if (kind === 'text') return { kind, text: data.toString('utf8') }
    if (kind === 'pdf') return { kind, data, mimeType: 'application/pdf' }
    return { kind, data, mimeType: record.mimeType as SupportedImageMimeType }
  }

  private async runAnalysis(record: AnalysisRecord, input: AnalysisInput): Promise<AssignmentAnalysis> {
    try {
      const referenceNow = this.now()
      const prompt = buildAssignmentAnalysisPrompt(referenceNow)
      // Decrypt immediately before constructing the Gemini request. The value is
      // passed only to the client adapter and is never included in a response or log.
      const apiKey = await this.apiKeyProvider.getDecryptedKey()
      if (!apiKey) {
        throw new ApiError({
          code: 'API_KEY_NOT_CONFIGURED',
          message: 'Gemini APIキーが設定されていません。'
        })
      }
      const rawResponse = await this.geminiClient.generateAssignment({
        apiKey,
        input,
        prompt,
        responseJsonSchema: GEMINI_ASSIGNMENT_JSON_SCHEMA
      })
      const output = parseGeminiResponse(rawResponse)
      if (!output.assignmentFound) {
        throw new ApiError({
          code: 'ASSIGNMENT_NOT_FOUND',
          message: '入力資料から課題または提出物を確認できませんでした。'
        })
      }
      const deadline = output.deadline ?? normalizeDeadline(output.deadlineSourceText, referenceNow)
      const ambiguousFields = output.ambiguousFields
        .filter((field) => shouldKeepAmbiguity(field, deadline, output.deadlineCandidates.length))
        .map((field) => ({
          field: field.field,
          reason: field.reason,
          ...(field.candidates.length > 0 ? { candidates: field.candidates } : {})
        }))
      const result: AssignmentAnalysisResult = {
        title: output.title,
        subject: output.subject,
        deadline,
        deadlineCandidates: output.deadlineCandidates,
        submissionMethod: output.submissionMethod,
        description: output.description,
        overallConfidence: output.overallConfidence,
        fieldConfidence: output.fieldConfidence,
        ambiguousFields,
        duplicateCandidates: []
      }
      const completed = await this.repository.update(record.id, (current) => ({
        ...current,
        updatedAt: this.now().toISOString(),
        status: 'completed',
        result,
        error: null
      }))
      if (!completed) throw new Error('Analysis record disappeared')
      return toAssignmentAnalysis(completed, this.apiBaseUrl)
    } catch (error) {
      // Preserve storage failures as storage failures; they must not be
      // mislabeled as Gemini failures, and a failed write must not report success.
      if (error instanceof AtomicJsonStoreError) throw error
      const apiError = toAnalysisApiError(error)
      await this.repository.update(record.id, (current) => ({
        ...current,
        updatedAt: this.now().toISOString(),
        status: 'failed',
        result: null,
        error: safeErrorInfo(apiError)
      }))
      throw apiError
    }
  }
}

function parseGeminiResponse(rawResponse: string) {
  let parsed: unknown
  try {
    parsed = JSON.parse(rawResponse)
  } catch {
    throw invalidResponse()
  }
  const validated = geminiAssignmentOutputSchema.safeParse(parsed)
  if (!validated.success) throw invalidResponse()
  return validated.data
}

function invalidResponse(): ApiError {
  return new ApiError({
    code: 'ANALYSIS_RESPONSE_INVALID',
    message: 'AI解析結果を確認できませんでした。もう一度お試しください。'
  })
}

function toAnalysisApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof GeminiClientError) {
    const errors: Record<GeminiClientError['kind'], ApiErrorInfo> = {
      invalid_key: { code: 'API_KEY_INVALID', message: 'Gemini APIキーが無効です。設定を確認してください。' },
      rate_limited: { code: 'AI_RATE_LIMITED', message: 'Gemini APIの利用上限に達しました。時間をおいてお試しください。' },
      timeout: { code: 'AI_TIMEOUT', message: '課題解析がタイムアウトしました。もう一度お試しください。' },
      service_unavailable: { code: 'AI_SERVICE_UNAVAILABLE', message: 'Gemini APIを一時的に利用できません。時間をおいてお試しください。' },
      invalid_response: { code: 'ANALYSIS_RESPONSE_INVALID', message: 'AI解析結果を確認できませんでした。もう一度お試しください。' },
      request_failed: { code: 'AI_ANALYSIS_FAILED', message: 'AI解析に失敗しました。時間をおいてお試しください。' }
    }
    return new ApiError(errors[error.kind])
  }
  return new ApiError({ code: 'AI_ANALYSIS_FAILED', message: 'AI解析に失敗しました。' })
}

function safeErrorInfo(error: ApiError): ApiErrorInfo {
  return { code: error.code, message: error.message }
}

function toAssignmentAnalysis(record: AnalysisRecord, apiBaseUrl: string): AssignmentAnalysis {
  const sourcePath = sourceKind(record) === 'image' ? 'image' : 'source'
  return {
    id: record.id,
    status: record.status,
    sourceImageUrl: `${apiBaseUrl}/assignment-analyses/${record.id}/${sourcePath}`,
    createdAt: record.createdAt,
    result: record.result,
    error: record.error
  }
}

function shouldKeepAmbiguity(
  field: { field: string; reason: string },
  deadline: string | null,
  candidateCount: number
): boolean {
  if (field.field !== 'deadline' || deadline === null || candidateCount > 1) return true
  // A numeric date remains usable when only its weekday conflicts. Preserve
  // that supplemental warning while dropping year/time omissions now resolved
  // by the deterministic application rules.
  return /曜日/.test(field.reason) && /(矛盾|不一致|一致しない)/.test(field.reason)
}

function sourceKind(record: AnalysisRecord): AnalysisInputKind {
  if (record.sourceKind) return record.sourceKind
  if (record.mimeType === 'application/pdf') return 'pdf'
  if (record.mimeType === 'text/plain') return 'text'
  return 'image'
}
