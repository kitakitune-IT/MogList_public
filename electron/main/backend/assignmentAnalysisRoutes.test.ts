// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiErrorResponse, AssignmentAnalysis } from '@shared/types/api'
import { MAX_IMAGE_SIZE_BYTES } from '@shared/constants'
import { createBackendServer } from './server'
import { GeminiClientError, type GenerateAssignmentRequest, type GeminiAnalysisClient } from './services/geminiAnalysisClient'
import type { SecretEncryptionProvider } from './services/geminiApiKeyProvider'

const TEST_KEY = 'test-gemini-key-1234567890'
const servers: FastifyInstance[] = []
const directories: string[] = []

class TestEncryption implements SecretEncryptionProvider {
  isEncryptionAvailable(): boolean { return true }
  encryptString(value: string): Buffer { return Buffer.from(value).reverse() }
  decryptString(value: Buffer): string { return Buffer.from(value).reverse().toString('utf8') }
}

class FakeGeminiClient implements GeminiAnalysisClient {
  requests: GenerateAssignmentRequest[] = []
  response = validGeminiResponse()
  error: Error | null = null
  async generateAssignment(request: GenerateAssignmentRequest): Promise<string> {
    this.requests.push(request)
    if (this.error) throw this.error
    return this.response
  }
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()))
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

async function tempUserData(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-analysis-test-'))
  directories.push(directory)
  return directory
}

async function createServer(client = new FakeGeminiClient(), userDataPath?: string) {
  const path = userDataPath ?? await tempUserData()
  const server = await createBackendServer({
    version: 'test', userDataPath: path, encryptionProvider: new TestEncryption(),
    geminiClient: client, logger: false
  })
  servers.push(server)
  return { server, client, userDataPath: path }
}

async function configureKey(server: FastifyInstance): Promise<void> {
  const response = await server.inject({
    method: 'PUT', url: '/api/v1/settings/gemini-api-key', payload: { apiKey: TEST_KEY }
  })
  expect(response.statusCode).toBe(200)
}

const fixtures = {
  'image/png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]),
  'image/jpeg': Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1]),
  'image/webp': Buffer.from('RIFFxxxxWEBPdata')
} as const

function multipart(files: Array<{ field?: string; mime: string; data: Buffer }>): { payload: Buffer; headers: Record<string, string> } {
  const boundary = 'mogulis-test-boundary'
  const chunks: Buffer[] = []
  files.forEach((file, index) => {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field ?? 'image'}"; filename="image-${index}.bin"\r\nContent-Type: ${file.mime}\r\n\r\n`))
    chunks.push(file.data, Buffer.from('\r\n'))
  })
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}

function validGeminiResponse(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    assignmentFound: true,
    title: '日本語レポート', subject: '情報科学',
    deadline: '2030-04-10T23:59:00+09:00',
    deadlineCandidates: [{ deadline: '2030-04-10T23:59:00+09:00', confidence: 'high' }],
    submissionMethod: 'LMS', description: '第1章を提出する', overallConfidence: 'high',
    fieldConfidence: { title: 'high', subject: 'high', deadline: 'high', submissionMethod: 'medium', description: 'high' },
    ambiguousFields: [], ...overrides
  })
}

async function analyze(server: FastifyInstance, mime = 'image/png', data = fixtures['image/png']) {
  return server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ mime, data }]) })
}

describe('assignment analysis API', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'] as const)('accepts a valid %s image and returns the existing completed contract', async (mime) => {
    const { server, client } = await createServer()
    await configureKey(server)
    const response = await analyze(server, mime, fixtures[mime])
    expect(response.statusCode).toBe(200)
    const analysis = response.json<AssignmentAnalysis>()
    expect(analysis.status).toBe('completed')
    expect(analysis.result).toMatchObject({ title: '日本語レポート', subject: '情報科学', duplicateCandidates: [] })
    expect(analysis.sourceImageUrl).toBe(`http://127.0.0.1:3000/api/v1/assignment-analyses/${analysis.id}/image`)
    expect(client.requests).toHaveLength(1)
    expect(client.requests[0]).toMatchObject({ apiKey: TEST_KEY, mimeType: mime })
    expect(client.requests[0].prompt).toContain('最初に現れる課題または提出物を一件だけ')
    expect(client.requests[0].prompt).toContain('Asia/Tokyo')
  })

  it('preserves nulls and Japanese text after JSON parsing and Zod validation', async () => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({ subject: null, deadline: null, submissionMethod: null, description: '日本語の説明', deadlineCandidates: [] })
    const { server } = await createServer(client)
    await configureKey(server)
    const result = (await analyze(server)).json<AssignmentAnalysis>().result
    expect(result).toMatchObject({ subject: null, deadline: null, submissionMethod: null, description: '日本語の説明' })
  })

  it('rejects missing, multiple, wrong-field, unsupported, empty, mismatched, and oversized images without calling Gemini', async () => {
    const { server, client } = await createServer()
    await configureKey(server)
    const requests = [
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([]) }),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ mime: 'image/png', data: fixtures['image/png'] }, { mime: 'image/png', data: fixtures['image/png'] }]) }),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field: 'file', mime: 'image/png', data: fixtures['image/png'] }]) }),
      analyze(server, 'text/plain', Buffer.from('not image')),
      analyze(server, 'image/png', Buffer.alloc(0)),
      analyze(server, 'image/png', Buffer.from('not a png')),
      analyze(server, 'image/png', Buffer.concat([fixtures['image/png'], Buffer.alloc(MAX_IMAGE_SIZE_BYTES)]))
    ]
    const responses = await Promise.all(requests)
    expect(responses.map((response) => response.statusCode)).toEqual([422, 422, 422, 422, 422, 422, 413])
    expect(responses[6].json<ApiErrorResponse>().error.code).toBe('FILE_TOO_LARGE')
    expect(client.requests).toHaveLength(0)
  })

  it('does not call Gemini when the API key is not configured', async () => {
    const { server, client } = await createServer()
    const response = await analyze(server)
    expect(response.statusCode).toBe(409)
    expect(response.json<ApiErrorResponse>().error.code).toBe('API_KEY_NOT_CONFIGURED')
    expect(client.requests).toHaveLength(0)
  })

  it('rejects no-assignment, invalid JSON, and schema mismatches safely', async () => {
    for (const [responseBody, code, status] of [
      [validGeminiResponse({ assignmentFound: false, title: null, subject: null, deadline: null, submissionMethod: null, description: null, deadlineCandidates: [] }), 'ASSIGNMENT_NOT_FOUND', 422],
      ['not-json', 'ANALYSIS_RESPONSE_INVALID', 502],
      [JSON.stringify({ assignmentFound: true, title: ['wrong'] }), 'ANALYSIS_RESPONSE_INVALID', 502]
    ] as const) {
      const client = new FakeGeminiClient(); client.response = responseBody
      const { server } = await createServer(client); await configureKey(server)
      const response = await analyze(server)
      expect(response.statusCode).toBe(status)
      expect(response.json<ApiErrorResponse>().error.code).toBe(code)
      expect(response.body).not.toContain(responseBody)
    }
  })

  it.each([
    ['invalid_key', 401, 'API_KEY_INVALID'], ['rate_limited', 429, 'AI_RATE_LIMITED'],
    ['timeout', 504, 'AI_TIMEOUT'], ['service_unavailable', 503, 'AI_SERVICE_UNAVAILABLE']
  ] as const)('maps Gemini %s failures', async (kind, status, code) => {
    const client = new FakeGeminiClient(); client.error = new GeminiClientError(kind)
    const { server } = await createServer(client); await configureKey(server)
    const response = await analyze(server)
    expect(response.statusCode).toBe(status)
    expect(response.json<ApiErrorResponse>().error.code).toBe(code)
  })

  it('atomically stores metadata and the original image without secrets or raw responses', async () => {
    const { server, userDataPath } = await createServer(); await configureKey(server)
    const analysis = (await analyze(server)).json<AssignmentAnalysis>()
    const metadata = await readFile(join(userDataPath, 'data', 'analyses.json'), 'utf8')
    expect(metadata).not.toContain(TEST_KEY)
    expect(metadata).not.toContain('assignmentFound')
    expect(JSON.parse(metadata).analyses[0]).toMatchObject({ id: analysis.id, status: 'completed', mimeType: 'image/png' })
    expect(await readFile(join(userDataPath, 'images', `${analysis.id}.png`))).toEqual(fixtures['image/png'])
  })

  it('serves only a persisted UUID image and blocks traversal-shaped IDs', async () => {
    const { server } = await createServer(); await configureKey(server)
    const analysis = (await analyze(server)).json<AssignmentAnalysis>()
    const image = await server.inject({ method: 'GET', url: `/api/v1/assignment-analyses/${analysis.id}/image` })
    expect(image.statusCode).toBe(200)
    expect(image.headers['content-type']).toContain('image/png')
    expect(image.rawPayload).toEqual(fixtures['image/png'])
    const traversal = await server.inject({ method: 'GET', url: '/api/v1/assignment-analyses/..%2Fsettings.json/image' })
    expect([404, 422]).toContain(traversal.statusCode)
  })

  it('reuses the persisted image and preserves analysisId on retry after restart', async () => {
    const userDataPath = await tempUserData()
    const first = await createServer(new FakeGeminiClient(), userDataPath); await configureKey(first.server)
    const created = (await analyze(first.server)).json<AssignmentAnalysis>()
    await first.server.close(); servers.splice(servers.indexOf(first.server), 1)
    const retryClient = new FakeGeminiClient()
    const second = await createServer(retryClient, userDataPath)
    const response = await second.server.inject({ method: 'POST', url: `/api/v1/assignment-analyses/${created.id}/retry` })
    expect(response.statusCode).toBe(200)
    expect(response.json<AssignmentAnalysis>().id).toBe(created.id)
    expect(retryClient.requests).toHaveLength(1)
    expect(retryClient.requests[0].image).toEqual(fixtures['image/png'])
  })

  it('does not overwrite corrupt analysis metadata', async () => {
    const userDataPath = await tempUserData()
    await mkdir(join(userDataPath, 'data'), { recursive: true })
    const filePath = join(userDataPath, 'data', 'analyses.json')
    await writeFile(filePath, '{ corrupt', 'utf8')
    await expect(createBackendServer({ version: 'test', userDataPath, logger: false })).rejects.toThrow()
    expect(await readFile(filePath, 'utf8')).toBe('{ corrupt')
  })
})
