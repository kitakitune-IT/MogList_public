// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiErrorResponse, GeminiApiKeyStatus } from '@shared/types/api'
import { createRuntimeApiConfig } from '@shared/constants'
import { SettingsRepository } from './repositories/settingsRepository'
import {
  StoredGeminiApiKeyProvider,
  type SecretEncryptionProvider
} from './services/geminiApiKeyProvider'
import { createBackendServer } from './server'

const TEST_API_KEY = 'test-gemini-key-1234567890'
const settingsPath = '/api/v1/settings/gemini-api-key'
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

class TestEncryptionProvider implements SecretEncryptionProvider {
  constructor(
    private readonly available = true,
    private readonly failDecryption = false
  ) {}

  isEncryptionAvailable(): boolean {
    return this.available
  }

  encryptString(value: string): Buffer {
    return Buffer.from(Buffer.from(value, 'utf8').map((byte) => byte ^ 0xa5))
  }

  decryptString(value: Buffer): string {
    if (this.failDecryption) throw new Error('Decryption failed')
    return Buffer.from(value.map((byte) => byte ^ 0xa5)).toString('utf8')
  }
}

async function createUserDataPath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-settings-test-'))
  temporaryDirectories.push(directory)
  return directory
}

async function createTestServer(
  userDataPath?: string,
  encryptionProvider: SecretEncryptionProvider = new TestEncryptionProvider()
): Promise<FastifyInstance> {
  const resolvedUserDataPath = userDataPath ?? (await createUserDataPath())
  const server = await createBackendServer({
    version: 'test-version',
    userDataPath: resolvedUserDataPath,
    apiBaseUrl: createRuntimeApiConfig(3000).baseUrl,
    encryptionProvider,
    logger: false
  })
  servers.push(server)
  return server
}

function removeServer(server: FastifyInstance): void {
  servers.splice(servers.indexOf(server), 1)
}

describe('Gemini API key settings', () => {
  it('returns an unconfigured status without exposing a key', async () => {
    const server = await createTestServer()
    const response = await server.inject({ method: 'GET', url: settingsPath })

    expect(response.statusCode).toBe(200)
    expect(response.json<GeminiApiKeyStatus>()).toEqual({
      configured: false,
      maskedKey: null,
      updatedAt: null
    })
  })

  it('encrypts, persists, masks, and restores a saved key', async () => {
    const userDataPath = await createUserDataPath()
    const encryption = new TestEncryptionProvider()
    const firstServer = await createTestServer(userDataPath, encryption)
    const putResponse = await firstServer.inject({
      method: 'PUT',
      url: settingsPath,
      payload: { apiKey: `  ${TEST_API_KEY}  ` }
    })
    const status = putResponse.json<GeminiApiKeyStatus>()

    expect(putResponse.statusCode).toBe(200)
    expect(status.configured).toBe(true)
    expect(status.maskedKey).toBe('••••••••7890')
    expect(Number.isNaN(Date.parse(status.updatedAt ?? ''))).toBe(false)
    expect(putResponse.body).not.toContain(TEST_API_KEY)

    const filePath = join(userDataPath, 'data', 'settings.json')
    const fileSource = await readFile(filePath, 'utf8')
    const document = JSON.parse(fileSource) as {
      version: number
      apiPort: number
      geminiApiKey: { encryptedValue: string; lastFour: string }
    }
    expect(document.version).toBe(2)
    expect(document.apiPort).toBe(3000)
    expect(document.geminiApiKey.encryptedValue).not.toBe(TEST_API_KEY)
    expect(document.geminiApiKey.lastFour).toBe('7890')
    expect(fileSource).not.toContain(TEST_API_KEY)

    await firstServer.close()
    removeServer(firstServer)
    const secondServer = await createTestServer(userDataPath, encryption)
    const getResponse = await secondServer.inject({ method: 'GET', url: settingsPath })
    expect(getResponse.json<GeminiApiKeyStatus>()).toEqual(status)
    expect(getResponse.body).not.toContain(TEST_API_KEY)
  })

  it('changes and deletes the key without retaining its record', async () => {
    const userDataPath = await createUserDataPath()
    const server = await createTestServer(userDataPath)
    await server.inject({
      method: 'PUT',
      url: settingsPath,
      payload: { apiKey: TEST_API_KEY }
    })

    const changed = await server.inject({
      method: 'PUT',
      url: settingsPath,
      payload: { apiKey: 'replacement-key-0987654321' }
    })
    expect(changed.json<GeminiApiKeyStatus>().maskedKey).toBe('••••••••4321')

    const deleted = await server.inject({ method: 'DELETE', url: settingsPath })
    expect(deleted.statusCode).toBe(204)
    expect(deleted.body).toBe('')

    const status = await server.inject({ method: 'GET', url: settingsPath })
    expect(status.json<GeminiApiKeyStatus>()).toEqual({
      configured: false,
      maskedKey: null,
      updatedAt: null
    })
    const fileSource = await readFile(join(userDataPath, 'data', 'settings.json'), 'utf8')
    expect(JSON.parse(fileSource)).toEqual({ version: 2, apiPort: 3000 })
  })

  it('reads, validates, saves, and resets the API port without changing the Gemini key', async () => {
    const userDataPath = await createUserDataPath()
    const server = await createTestServer(userDataPath)
    await server.inject({ method: 'PUT', url: settingsPath, payload: { apiKey: TEST_API_KEY } })

    expect((await server.inject({ method: 'GET', url: '/api/v1/settings/api-port' })).json()).toEqual({ apiPort: 3000 })
    expect((await server.inject({ method: 'PUT', url: '/api/v1/settings/api-port', payload: { apiPort: 4000 } })).json()).toEqual({ apiPort: 4000 })

    for (const apiPort of [1023, 65536, 3000.5, '3000']) {
      const response = await server.inject({
        method: 'PUT',
        url: '/api/v1/settings/api-port',
        payload: { apiPort }
      })
      expect(response.statusCode).toBe(422)
    }

    expect((await server.inject({ method: 'POST', url: '/api/v1/settings/api-port/reset' })).json()).toEqual({ apiPort: 3000 })
    const document = JSON.parse(await readFile(join(userDataPath, 'data', 'settings.json'), 'utf8'))
    expect(document).toMatchObject({ version: 2, apiPort: 3000 })
    expect(document.geminiApiKey).toBeDefined()
  })

  it('rejects empty, short, multiline, non-string, and oversized keys', async () => {
    const server = await createTestServer()
    const payloads = [
      { apiKey: '' },
      { apiKey: 'short' },
      { apiKey: `${TEST_API_KEY}\nsecond-line` },
      { apiKey: 12345 },
      { apiKey: 'x'.repeat(513) }
    ]

    for (const payload of payloads) {
      const response = await server.inject({ method: 'PUT', url: settingsPath, payload })
      expect(response.statusCode).toBe(422)
      expect(response.json<ApiErrorResponse>().error.code).toBe('VALIDATION_ERROR')
    }
  })

  it('rejects saving when safeStorage encryption is unavailable', async () => {
    const server = await createTestServer(
      await createUserDataPath(),
      new TestEncryptionProvider(false)
    )
    const response = await server.inject({
      method: 'PUT',
      url: settingsPath,
      payload: { apiKey: TEST_API_KEY }
    })

    expect(response.statusCode).toBe(500)
    expect(response.json<ApiErrorResponse>().error.code).toBe(
      'API_KEY_STORAGE_UNAVAILABLE'
    )
    expect(response.body).not.toContain(TEST_API_KEY)
  })

  it('provides decrypted keys internally and reports decryption failures safely', async () => {
    const userDataPath = await createUserDataPath()
    const repository = new SettingsRepository(join(userDataPath, 'data', 'settings.json'))
    await repository.initialize()
    const provider = new StoredGeminiApiKeyProvider(repository, new TestEncryptionProvider())
    await provider.save(TEST_API_KEY)
    await expect(provider.getDecryptedKey()).resolves.toBe(TEST_API_KEY)

    const failingProvider = new StoredGeminiApiKeyProvider(
      repository,
      new TestEncryptionProvider(true, true)
    )
    await expect(failingProvider.getDecryptedKey()).rejects.toMatchObject({
      code: 'API_KEY_STORAGE_READ_FAILED',
      message: '保存済みのAPIキーを読み込めませんでした。'
    })
    await repository.flush()
  })

  it('does not overwrite a corrupt settings file', async () => {
    const userDataPath = await createUserDataPath()
    const firstServer = await createTestServer(userDataPath)
    await firstServer.close()
    removeServer(firstServer)

    const filePath = join(userDataPath, 'data', 'settings.json')
    const corruptSource = '{ invalid settings JSON'
    await writeFile(filePath, corruptSource, 'utf8')

    await expect(
      createBackendServer({
        version: 'test-version',
        userDataPath,
        apiBaseUrl: createRuntimeApiConfig(3000).baseUrl,
        encryptionProvider: new TestEncryptionProvider(),
        logger: false
      })
    ).rejects.toThrow('保存データを読み込めませんでした。')
    expect(await readFile(filePath, 'utf8')).toBe(corruptSource)
  })
})
