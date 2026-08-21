// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { SecretEncryptionProvider } from './services/geminiApiKeyProvider'
import { SettingsRepository } from './repositories/settingsRepository'
import { resolveSettingsFilePath } from './settingsPath'
import { startBackend, stopBackend } from './lifecycle'

const directories: string[] = []
const encryption: SecretEncryptionProvider = {
  isEncryptionAvailable: () => true,
  encryptString: (value) => Buffer.from(value),
  decryptString: (value) => value.toString('utf8')
}

afterEach(async () => {
  await stopBackend()
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function userDataPath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-lifecycle-test-'))
  directories.push(directory)
  return directory
}

async function startWithPort(apiPort?: number) {
  const path = await userDataPath()
  if (apiPort !== undefined) {
    const repository = new SettingsRepository(resolveSettingsFilePath(path))
    await repository.initialize()
    await repository.saveApiPort(apiPort)
  }
  const listened: { host: string; port: number }[] = []
  const started = await startBackend({
    version: 'test',
    userDataPath: path,
    encryptionProvider: encryption,
    logger: false,
    listen: async (_server, address) => {
      listened.push(address)
    }
  })
  return { path, listened, started }
}

describe('backend runtime port startup', () => {
  it('passes the default 3000 port to Fastify listen', async () => {
    const { listened, started } = await startWithPort()
    expect(listened).toEqual([{ host: '127.0.0.1', port: 3000 }])
    expect(started.runtimeApiConfig.baseUrl).toBe('http://127.0.0.1:3000/api/v1')
  })

  it('passes a persisted custom 4000 port to Fastify listen', async () => {
    const { listened, started } = await startWithPort(4000)
    expect(listened).toEqual([{ host: '127.0.0.1', port: 4000 }])
    expect(started.runtimeApiConfig.baseUrl).toBe('http://127.0.0.1:4000/api/v1')
  })

  it('reports conflict code, host, port, and absolute settings path', async () => {
    const path = await userDataPath()
    const conflict = Object.assign(new Error('address already in use'), { code: 'EADDRINUSE' })
    await expect(
      startBackend({
        version: 'test',
        userDataPath: path,
        encryptionProvider: encryption,
        logger: false,
        listen: async () => Promise.reject(conflict)
      })
    ).rejects.toMatchObject({
      code: 'EADDRINUSE',
      host: '127.0.0.1',
      port: 3000,
      settingsFilePath: resolveSettingsFilePath(path)
    })
  })

  it('treats an explicit invalid apiPort as a settings startup error without rewriting the file', async () => {
    const path = await userDataPath()
    const settingsFilePath = resolveSettingsFilePath(path)
    const invalidSource = JSON.stringify({ version: 2, apiPort: 99999 })
    await mkdir(join(path, 'data'), { recursive: true })
    await writeFile(settingsFilePath, invalidSource, 'utf8')

    await expect(
      startBackend({
        version: 'test',
        userDataPath: path,
        encryptionProvider: encryption,
        logger: false,
        listen: async () => undefined
      })
    ).rejects.toMatchObject({
      code: 'SETTINGS_READ_FAILED',
      host: '127.0.0.1',
      port: null,
      settingsFilePath
    })
    expect(await readFile(settingsFilePath, 'utf8')).toBe(invalidSource)
  })
})
