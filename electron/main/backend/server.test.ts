// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiHealth } from '@shared/types/api'
import { createRuntimeApiConfig } from '@shared/constants'
import { createBackendServer, type CreateBackendServerOptions } from './server'

const servers: FastifyInstance[] = []
const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createTestServer(
  options: Omit<CreateBackendServerOptions, 'userDataPath' | 'apiBaseUrl'>
): Promise<FastifyInstance> {
  const userDataPath = await mkdtemp(join(tmpdir(), 'mogulis-health-test-'))
  temporaryDirectories.push(userDataPath)
  const server = await createBackendServer({
    ...options,
    userDataPath,
    apiBaseUrl: createRuntimeApiConfig(3000).baseUrl
  })
  servers.push(server)
  return server
}

describe('backend health endpoint', () => {
  it('returns the injected app version and a live health response', async () => {
    const server = await createTestServer({ version: 'test-version', logger: false })

    const response = await server.inject({ method: 'GET', url: '/api/v1/health' })
    const payload = response.json<ApiHealth>()

    expect(response.statusCode).toBe(200)
    expect(payload.status).toBe('ok')
    expect(payload.mode).toBe('live')
    expect(payload.version).toBe('test-version')
    expect(payload.storageRecoveries).toEqual([])
    expect(Number.isNaN(Date.parse(payload.checkedAt))).toBe(false)
  })

  it('returns 404 for an unknown path', async () => {
    const server = await createTestServer({ version: 'test-version', logger: false })

    const response = await server.inject({ method: 'GET', url: '/api/v1/unknown' })

    expect(response.statusCode).toBe(404)
  })

  it('allows only configured, null, or missing origins', async () => {
    const server = await createTestServer({
      version: 'test-version',
      allowedOrigins: ['http://127.0.0.1:5173'],
      logger: false
    })
    const developmentRenderer = await server.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'http://127.0.0.1:5173' }
    })
    const packagedRenderer = await server.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'null' }
    })
    const blockedOrigin = await server.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { origin: 'https://example.com' }
    })
    const localDiagnostic = await server.inject({
      method: 'GET',
      url: '/api/v1/health'
    })

    expect(developmentRenderer.headers['access-control-allow-origin']).toBe(
      'http://127.0.0.1:5173'
    )
    expect(packagedRenderer.headers['access-control-allow-origin']).toBe('null')
    expect(blockedOrigin.headers['access-control-allow-origin']).toBeUndefined()
    expect(localDiagnostic.statusCode).toBe(200)
  })

  it.each(['PUT', 'PATCH', 'DELETE'])('allows %s preflight requests', async (method) => {
    const origin = 'http://127.0.0.1:5173'
    const server = await createTestServer({
      version: 'test-version',
      allowedOrigins: [origin],
      logger: false
    })

    const response = await server.inject({
      method: 'OPTIONS',
      url: '/api/v1/tasks/00000000-0000-4000-8000-000000000000',
      headers: {
        origin,
        'access-control-request-method': method,
        'access-control-request-headers': 'content-type'
      }
    })

    expect(response.statusCode).toBe(204)
    expect(response.headers['access-control-allow-origin']).toBe(origin)
    expect(response.headers['access-control-allow-methods']).toContain(method)
    expect(response.headers['access-control-allow-headers']).toBe('content-type')
  })
})
