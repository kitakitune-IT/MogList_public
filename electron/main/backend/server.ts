import cors from '@fastify/cors'
import Fastify, { type FastifyInstance } from 'fastify'
import { join } from 'node:path'
import { BACKEND_API_PREFIX } from '@shared/constants'
import {
  ApiError,
  type ApiErrorResponse,
  type ApiHealth,
  type StorageRecoveryNotice
} from '@shared/types/api'
import { SettingsRepository } from './repositories/settingsRepository'
import { resolveSettingsFilePath } from './settingsPath'
import { AnalysisRepository } from './repositories/analysisRepository'
import { TaskRepository } from './repositories/taskRepository'
import { registerAssignmentAnalysisRoutes } from './routes/assignmentAnalysisRoutes'
import { registerSettingsRoutes } from './routes/settingsRoutes'
import { registerTaskRoutes } from './routes/taskRoutes'
import {
  StoredGeminiApiKeyProvider,
  unavailableEncryptionProvider,
  type SecretEncryptionProvider
} from './services/geminiApiKeyProvider'
import { TaskService } from './services/taskService'
import { TaskStatusSummaryService } from './services/taskStatusSummaryService'
import { AtomicJsonStoreError } from './storage/atomicJsonStore'
import { AnalysisImageStore, AnalysisImageStoreError } from './storage/analysisImageStore'
import { AssignmentAnalysisService } from './services/assignmentAnalysisService'
import {
  GoogleGeminiAnalysisClient,
  type GeminiAnalysisClient
} from './services/geminiAnalysisClient'

export interface CreateBackendServerOptions {
  version: string
  userDataPath: string
  encryptionProvider?: SecretEncryptionProvider
  allowedOrigins?: readonly string[]
  logger?: boolean
  geminiClient?: GeminiAnalysisClient
  now?: () => Date
  settingsRepository?: SettingsRepository
  apiBaseUrl: string
}

/**
 * Builds the local HTTP API without opening a port. Keeping creation separate
 * from listen() lets tests exercise routes through Fastify.inject().
 */
export async function createBackendServer(
  options: CreateBackendServerOptions
): Promise<FastifyInstance> {
  const server = Fastify({ logger: options.logger ?? true })
  const allowedOrigins = new Set(options.allowedOrigins ?? [])
  const storageRecoveries: StorageRecoveryNotice[] = []

  await server.register(cors, {
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    origin(origin, callback) {
      // Requests without Origin are used by local diagnostics. Chromium uses
      // the literal "null" origin for the packaged file:// renderer.
      const allowed =
        origin === undefined || origin === 'null' || allowedOrigins.has(origin)
      callback(null, allowed)
    }
  })

  server.get(`${BACKEND_API_PREFIX}/health`, async (): Promise<ApiHealth> => ({
    status: 'ok',
    version: options.version,
    mode: 'live',
    checkedAt: new Date().toISOString(),
    storageRecoveries: structuredClone(storageRecoveries)
  }))

  const taskRepository = new TaskRepository(join(options.userDataPath, 'data', 'tasks.json'), {
    onRecovered: (notice) => storageRecoveries.push(notice)
  })
  const settingsRepository =
    options.settingsRepository ?? new SettingsRepository(resolveSettingsFilePath(options.userDataPath))
  const analysisRepository = new AnalysisRepository(
    join(options.userDataPath, 'data', 'analyses.json')
  )
  try {
    const initializationResults = await Promise.allSettled([
      taskRepository.initialize(),
      settingsRepository.initialize(),
      analysisRepository.initialize()
    ])
    const failed = initializationResults.find(
      (result): result is PromiseRejectedResult => result.status === 'rejected'
    )
    if (failed) throw failed.reason
  } catch (error) {
    server.log.error({ err: error }, 'Failed to initialize local data storage')
    await server.close().catch(() => undefined)
    throw error
  }

  server.addHook('onClose', async () => {
    await Promise.all([
      taskRepository.flush(),
      settingsRepository.flush(),
      analysisRepository.flush()
    ])
  })

  const geminiApiKeyProvider = new StoredGeminiApiKeyProvider(
    settingsRepository,
    options.encryptionProvider ?? unavailableEncryptionProvider
  )
  await registerTaskRoutes(
    server,
    new TaskService(taskRepository),
    new TaskStatusSummaryService(taskRepository, options.now)
  )
  await registerSettingsRoutes(server, geminiApiKeyProvider, settingsRepository)
  registerAssignmentAnalysisRoutes(
    server,
    new AssignmentAnalysisService(
      analysisRepository,
      new AnalysisImageStore(
        join(options.userDataPath, 'images'),
        join(options.userDataPath, 'analysis-sources')
      ),
      geminiApiKeyProvider,
      options.geminiClient ?? new GoogleGeminiAnalysisClient(),
      options.apiBaseUrl,
      options.now
    )
  )

  server.setNotFoundHandler((_request, reply) => {
    const response: ApiErrorResponse = {
      error: { code: 'NOT_FOUND', message: '指定されたAPIが見つかりませんでした。' }
    }
    return reply.code(404).send(response)
  })

  server.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) {
      const response: ApiErrorResponse = {
        error: { code: error.code, message: error.message, details: error.details }
      }
      const statusCode = apiErrorStatus(error.code)
      return reply.code(statusCode).send(response)
    }

    if (error instanceof AnalysisImageStoreError) {
      server.log.error({ err: error }, `Local analysis source ${error.operation} failed`)
      const response: ApiErrorResponse = {
        error: {
          code: error.operation === 'read' ? 'STORAGE_READ_FAILED' : 'STORAGE_WRITE_FAILED',
          message:
            error.operation === 'read'
              ? '解析元データを読み込めませんでした。'
              : '解析元データを保存できませんでした。'
        }
      }
      return reply.code(500).send(response)
    }

    if (error instanceof AtomicJsonStoreError) {
      server.log.error({ err: error }, `Local data storage ${error.operation} failed`)
      const response: ApiErrorResponse = {
        error: {
          code: error.operation === 'read' ? 'STORAGE_READ_FAILED' : 'STORAGE_WRITE_FAILED',
          message:
            error.operation === 'read'
              ? '保存データを読み込めませんでした。'
              : '課題を保存できませんでした。'
        }
      }
      return reply.code(500).send(response)
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'FST_ERR_CTP_INVALID_JSON_BODY'
    ) {
      const response: ApiErrorResponse = {
        error: { code: 'VALIDATION_ERROR', message: '入力内容を確認してください。' }
      }
      return reply.code(422).send(response)
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' ||
        error.code === 'FST_ERR_CTP_BODY_TOO_LARGE')
    ) {
      const response: ApiErrorResponse = {
        error:
          error.code === 'FST_ERR_CTP_BODY_TOO_LARGE'
            ? { code: 'FILE_TOO_LARGE', message: '入力サイズが上限を超えています。' }
            : { code: 'VALIDATION_ERROR', message: 'Content-Typeを確認してください。' }
      }
      return reply.code(error.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? 413 : 422).send(response)
    }

    server.log.error({ err: error }, 'Unhandled backend error')
    const response: ApiErrorResponse = {
      error: { code: 'UNKNOWN_ERROR', message: '内部エラーが発生しました。' }
    }
    return reply.code(500).send(response)
  })

  return server
}

function apiErrorStatus(code: ApiError['code']): number {
  if (code === 'NOT_FOUND') return 404
  if (code === 'API_KEY_INVALID') return 401
  if (code === 'AI_RATE_LIMITED') return 429
  if (code === 'FILE_TOO_LARGE') return 413
  if (code === 'AI_TIMEOUT') return 504
  if (code === 'AI_SERVICE_UNAVAILABLE') return 503
  if (code === 'ANALYSIS_RESPONSE_INVALID') return 502
  if (
    code === 'VALIDATION_ERROR' ||
    code === 'UNSUPPORTED_FILE_TYPE' ||
    code === 'INVALID_IMAGE' ||
    code === 'ASSIGNMENT_NOT_FOUND'
  ) return 422
  if (code === 'API_KEY_NOT_CONFIGURED') return 409
  return 500
}
