// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SettingsRepository } from './settingsRepository'

const directories: string[] = []
const encryptedKey = {
  encryptedValue: Buffer.from('existing-secret').toString('base64'),
  lastFour: '7890',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function createFile(value?: unknown): Promise<{ filePath: string; repository: SettingsRepository }> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-settings-repository-test-'))
  directories.push(directory)
  const filePath = join(directory, 'settings.json')
  if (value !== undefined) await writeFile(filePath, JSON.stringify(value), 'utf8')
  return { filePath, repository: new SettingsRepository(filePath) }
}

async function readDocument(filePath: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(filePath, 'utf8')) as Record<string, unknown>
}

describe('SettingsRepository migration', () => {
  it('migrates v1 to v2, defaults apiPort, and preserves the encrypted Gemini key', async () => {
    const { filePath, repository } = await createFile({ version: 1, geminiApiKey: encryptedKey })
    await repository.initialize()

    expect(await repository.getApiPort()).toBe(3000)
    expect(await repository.getGeminiApiKey()).toEqual(encryptedKey)
    expect(await readDocument(filePath)).toEqual({
      version: 2,
      apiPort: 3000,
      geminiApiKey: encryptedKey
    })
  })

  it('fills a missing v2 apiPort with 3000 and persists the completed document', async () => {
    const { filePath, repository } = await createFile({ version: 2, geminiApiKey: encryptedKey })
    await repository.initialize()
    expect(await readDocument(filePath)).toEqual({
      version: 2,
      apiPort: 3000,
      geminiApiKey: encryptedKey
    })
  })

  it.each(['abc', 0, 99999, 3000.5])('rejects an explicitly invalid apiPort without rewriting it: %s', async (apiPort) => {
    const source = { version: 2, apiPort, geminiApiKey: encryptedKey }
    const { filePath, repository } = await createFile(source)
    await expect(repository.initialize()).rejects.toThrow('保存データを読み込めませんでした。')
    expect(JSON.parse(await readFile(filePath, 'utf8'))).toEqual(source)
  })
})

describe('SettingsRepository merge updates and validation', () => {
  it('preserves the Gemini key when changing and resetting only the port', async () => {
    const { filePath, repository } = await createFile({
      version: 2,
      apiPort: 4000,
      geminiApiKey: encryptedKey
    })
    await repository.initialize()
    await repository.saveApiPort(5000)
    expect(await readDocument(filePath)).toEqual({ version: 2, apiPort: 5000, geminiApiKey: encryptedKey })
    await repository.resetApiPort()
    expect(await readDocument(filePath)).toEqual({ version: 2, apiPort: 3000, geminiApiKey: encryptedKey })
  })

  it('preserves apiPort when changing and deleting the Gemini key', async () => {
    const { filePath, repository } = await createFile({ version: 2, apiPort: 5000 })
    await repository.initialize()
    await repository.saveGeminiApiKey(encryptedKey)
    expect(await readDocument(filePath)).toEqual({ version: 2, apiPort: 5000, geminiApiKey: encryptedKey })
    await repository.deleteGeminiApiKey()
    expect(await readDocument(filePath)).toEqual({ version: 2, apiPort: 5000 })
  })

  it.each([1024, 65535])('accepts boundary port %i', async (apiPort) => {
    const { repository } = await createFile()
    await repository.initialize()
    await expect(repository.saveApiPort(apiPort)).resolves.toBeUndefined()
    expect(await repository.getApiPort()).toBe(apiPort)
  })

  it.each([1023, 65536, 3000.5, '3000'])('rejects invalid persisted port %s', async (apiPort) => {
    const { filePath, repository } = await createFile()
    await repository.initialize()
    await expect(repository.saveApiPort(apiPort as number)).rejects.toThrow()
    expect(await readDocument(filePath)).toEqual({ version: 2, apiPort: 3000 })
  })
})
