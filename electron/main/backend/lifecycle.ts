import type { FastifyInstance } from 'fastify'
import { BACKEND_HOST, BACKEND_PORT } from '@shared/constants'
import { createBackendServer } from './server'
import { backendStatusEvents } from './taskEvents'
import type { SecretEncryptionProvider } from './services/geminiApiKeyProvider'

export interface StartBackendOptions {
  version: string
  userDataPath: string
  encryptionProvider: SecretEncryptionProvider
  developmentRendererUrl?: string
}

let backend: FastifyInstance | null = null
let startPromise: Promise<FastifyInstance> | null = null
let stopPromise: Promise<void> | null = null

function rendererOrigin(rendererUrl: string | undefined): string | null {
  if (!rendererUrl) return null
  return new URL(rendererUrl).origin
}

/** Starts the local backend once and resolves only after listen() succeeds. */
export async function startBackend(options: StartBackendOptions): Promise<FastifyInstance> {
  if (backend) return backend
  if (startPromise) return startPromise
  if (stopPromise) await stopPromise

  const origin = rendererOrigin(options.developmentRendererUrl)
  startPromise = (async () => {
    const server = await createBackendServer({
      version: options.version,
      userDataPath: options.userDataPath,
      encryptionProvider: options.encryptionProvider,
      allowedOrigins: origin ? [origin] : []
    })

    try {
      await server.listen({ host: BACKEND_HOST, port: BACKEND_PORT })
      backend = server
      backendStatusEvents.emit('status', 'ok')
      return server
    } catch (error) {
      await server.close().catch(() => undefined)
      backendStatusEvents.emit('status', 'down')
      throw error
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
    if (server) await server.close()
    backendStatusEvents.emit('status', 'down')
  })()

  try {
    await stopPromise
  } finally {
    stopPromise = null
  }
}
