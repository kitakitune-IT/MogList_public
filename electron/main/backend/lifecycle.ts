import type { FastifyInstance } from 'fastify'
import {
  BACKEND_HOST,
  createRuntimeApiConfig,
  type RuntimeApiConfig
} from '@shared/constants'
import { createBackendServer } from './server'
import { backendStatusEvents } from './taskEvents'
import type { SecretEncryptionProvider } from './services/geminiApiKeyProvider'
import { SettingsRepository } from './repositories/settingsRepository'
import { resolveSettingsFilePath } from './settingsPath'
import { toBackendStartupError } from './startupError'

export interface StartBackendOptions {
  version: string
  userDataPath: string
  encryptionProvider: SecretEncryptionProvider
  developmentRendererUrl?: string
  logger?: boolean
  listen?: (
    server: FastifyInstance,
    address: { host: string; port: number }
  ) => Promise<unknown>
}

export interface StartedBackend {
  server: FastifyInstance
  runtimeApiConfig: RuntimeApiConfig
  settingsFilePath: string
}

let backend: FastifyInstance | null = null
let startedBackend: StartedBackend | null = null
let startPromise: Promise<StartedBackend> | null = null
let stopPromise: Promise<void> | null = null

function rendererOrigin(rendererUrl: string | undefined): string | null {
  if (!rendererUrl) return null
  return new URL(rendererUrl).origin
}

/** Starts the local backend once and resolves only after listen() succeeds. */
export async function startBackend(options: StartBackendOptions): Promise<StartedBackend> {
  if (startedBackend) return startedBackend
  if (startPromise) return startPromise
  if (stopPromise) await stopPromise

  const origin = rendererOrigin(options.developmentRendererUrl)
  const settingsFilePath = resolveSettingsFilePath(options.userDataPath)
  startPromise = (async () => {
    const settingsRepository = new SettingsRepository(settingsFilePath)
    let runtimeApiConfig: RuntimeApiConfig | null = null
    let server: FastifyInstance | null = null

    try {
      await settingsRepository.initialize()
      runtimeApiConfig = createRuntimeApiConfig(await settingsRepository.getApiPort())
      server = await createBackendServer({
        version: options.version,
        userDataPath: options.userDataPath,
        encryptionProvider: options.encryptionProvider,
        allowedOrigins: origin ? [origin] : [],
        logger: options.logger,
        settingsRepository,
        apiBaseUrl: runtimeApiConfig.baseUrl
      })
      const address = { host: runtimeApiConfig.host, port: runtimeApiConfig.port }
      await (options.listen
        ? options.listen(server, address)
        : server.listen(address))
      backend = server
      startedBackend = { server, runtimeApiConfig, settingsFilePath }
      backendStatusEvents.emit('status', 'ok')
      return startedBackend
    } catch (error) {
      await server?.close().catch(() => undefined)
      backendStatusEvents.emit('status', 'down')
      throw toBackendStartupError(error, runtimeApiConfig, settingsFilePath, BACKEND_HOST)
    }
  })()

  try {
    return await startPromise
  } finally {
    startPromise = null
  }
}

/** Stops the local backend once; concurrent calls share the same close operation. */
export async function stopBackend(): Promise<void> {
  if (stopPromise) return stopPromise

  stopPromise = (async () => {
    if (startPromise) {
      try {
        await startPromise
      } catch {
        return
      }
    }

    const server = backend
    backend = null
    startedBackend = null
    if (server) await server.close()
    backendStatusEvents.emit('status', 'down')
  })()

  try {
    await stopPromise
  } finally {
    stopPromise = null
  }
}
