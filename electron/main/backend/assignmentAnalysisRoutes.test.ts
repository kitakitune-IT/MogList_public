// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiErrorResponse, AssignmentAnalysis } from '@shared/types/api'
import { createRuntimeApiConfig, MAX_IMAGE_SIZE_BYTES } from '@shared/constants'
import { MAX_ANALYSIS_TEXT_LENGTH } from './schemas/assignmentAnalysisSchema'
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

async function createServer(
  client = new FakeGeminiClient(),
  userDataPath?: string,
  now?: () => Date,
  apiBaseUrl = createRuntimeApiConfig(3000).baseUrl
) {
  const path = userDataPath ?? await tempUserData()
  const server = await createBackendServer({
    version: 'test', userDataPath: path, encryptionProvider: new TestEncryption(),
    geminiClient: client, logger: false, now, apiBaseUrl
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
const pdf = Buffer.from('%PDF-1.7\n% 日本語PDF fixture\n1 0 obj\n<<>>\nendobj\n%%EOF')

function multipart(files: Array<{ field?: string; mime: string; data: Buffer }>): { payload: Buffer; headers: Record<string, string> } {
  const boundary = 'mogulis-test-boundary'
  const chunks: Buffer[] = []
  files.forEach((file, index) => {
    chunks.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field ?? 'image'}"; filename="untrusted-${index}.bin"\r\nContent-Type: ${file.mime}\r\n\r\n`))
    chunks.push(file.data, Buffer.from('\r\n'))
  })
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}

function multipartWithFieldAndFile(): { payload: Buffer; headers: Record<string, string> } {
  const boundary = 'mogulis-mixed-boundary'
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="text"\r\n\r\n課題\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="x.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    pdf,
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ])
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } }
}

function validGeminiResponse(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    assignmentFound: true,
    title: '日本語レポート', subject: '情報科学',
    deadline: '2030-04-10T23:59:00+09:00',
    deadlineSourceText: null,
    deadlineCandidates: [{ deadline: '2030-04-10T23:59:00+09:00', confidence: 'high' }],
    submissionMethod: 'LMS', description: '第1章を提出する', overallConfidence: 'high',
    fieldConfidence: { title: 'high', subject: 'high', deadline: 'high', submissionMethod: 'medium', description: 'high' },
    ambiguousFields: [], ...overrides
  })
}

async function analyzeImage(
  server: FastifyInstance,
  mime: keyof typeof fixtures = 'image/png',
  data: Buffer = fixtures['image/png'],
  field = 'image'
) {
  return server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field, mime, data }]) })
}

async function analyzePdf(server: FastifyInstance, data = pdf, mime = 'application/pdf') {
  return server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field: 'file', mime, data }]) })
}

async function analyzeText(server: FastifyInstance, text: unknown) {
  return server.inject({
    method: 'POST', url: '/api/v1/assignment-analyses',
    headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ text })
  })
}

describe('assignment analysis API', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'] as const)('accepts a valid legacy %s image with the existing response contract', async (mime) => {
    const { server, client } = await createServer(); await configureKey(server)
    const response = await analyzeImage(server, mime, fixtures[mime])
    expect(response.statusCode).toBe(200)
    const analysis = response.json<AssignmentAnalysis>()
    expect(analysis).toMatchObject({ status: 'completed', result: { title: '日本語レポート', duplicateCandidates: [] } })
    expect(analysis.sourceImageUrl).toBe(`http://127.0.0.1:3000/api/v1/assignment-analyses/${analysis.id}/image`)
    expect(client.requests).toHaveLength(1)
    expect(client.requests[0].input).toMatchObject({ kind: 'image', mimeType: mime, data: fixtures[mime] })
  })

  it('also accepts an image in the new file field', async () => {
    const { server, client } = await createServer(); await configureKey(server)
    expect((await analyzeImage(server, 'image/png', fixtures['image/png'], 'file')).statusCode).toBe(200)
    expect(client.requests[0].input.kind).toBe('image')
  })

  it('preserves nulls and Japanese text through shared structured-output validation', async () => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({ subject: null, deadline: null, submissionMethod: null, description: '日本語の説明', deadlineCandidates: [] })
    const { server } = await createServer(client); await configureKey(server)
    const result = (await analyzeImage(server)).json<AssignmentAnalysis>().result
    expect(result).toMatchObject({ subject: null, deadline: null, submissionMethod: null, description: '日本語の説明' })
  })

  it.each(['image', 'pdf', 'text'] as const)('normalizes deadlineSourceText for %s without exposing the private field', async (kind) => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({
      deadline: null,
      deadlineSourceText: '締め切り：8月8日 23:59',
      deadlineCandidates: []
    })
    const fixedNow = () => new Date('2026-08-07T03:00:00.000Z')
    const { server } = await createServer(client, undefined, fixedNow); await configureKey(server)
    const response = kind === 'image'
      ? await analyzeImage(server)
      : kind === 'pdf'
        ? await analyzePdf(server)
        : await analyzeText(server, '元資料はそのまま保存する')
    expect(response.statusCode).toBe(200)
    expect(response.json<AssignmentAnalysis>().result?.deadline).toBe('2026-08-08T23:59:00+09:00')
    expect(response.body).not.toContain('deadlineSourceText')
    expect(client.requests[0].prompt).toContain('2026-08-07T03:00:00.000Z')
  })

  it('defaults a selected date without time to 23:59', async () => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({
      deadline: null,
      deadlineSourceText: '締切：8月8日',
      deadlineCandidates: [],
      ambiguousFields: [{
        field: 'deadline', reason: '年と時刻が省略されているため確定できません', candidates: ['8月8日']
      }]
    })
    const { server } = await createServer(client, undefined, () => new Date('2026-08-07T03:00:00.000Z'))
    await configureKey(server)
    const result = (await analyzeImage(server)).json<AssignmentAnalysis>().result
    expect(result?.deadline).toBe('2026-08-08T23:59:00+09:00')
    expect(result?.ambiguousFields).toEqual([])
  })

  it('keeps a weekday-conflict warning without discarding the numeric deadline', async () => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({
      deadline: null,
      deadlineSourceText: '締切 8月8日（金）',
      deadlineCandidates: [],
      ambiguousFields: [{
        field: 'deadline', reason: '数値日付と曜日が一致しない', candidates: ['8月8日（金）']
      }]
    })
    const { server } = await createServer(client, undefined, () => new Date('2026-08-07T03:00:00.000Z'))
    await configureKey(server)
    const result = (await analyzeImage(server)).json<AssignmentAnalysis>().result
    expect(result?.deadline).toBe('2026-08-08T23:59:00+09:00')
    expect(result?.ambiguousFields).toHaveLength(1)
  })

  it('keeps a complete Gemini deadline instead of overwriting its explicit time', async () => {
    const client = new FakeGeminiClient()
    client.response = validGeminiResponse({
      deadline: '2026-08-08T17:00:00+09:00',
      deadlineSourceText: '締切：8月8日',
      deadlineCandidates: []
    })
    const { server } = await createServer(client, undefined, () => new Date('2026-08-07T03:00:00.000Z'))
    await configureKey(server)
    expect((await analyzeImage(server)).json<AssignmentAnalysis>().result?.deadline)
      .toBe('2026-08-08T17:00:00+09:00')
  })

  it('rejects missing, multiple, wrong-field, unsupported, empty, mismatched, and oversized images without Gemini', async () => {
    const { server, client } = await createServer(); await configureKey(server)
    const responses = await Promise.all([
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([]) }),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ mime: 'image/png', data: fixtures['image/png'] }, { mime: 'image/png', data: fixtures['image/png'] }]) }),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field: 'wrong', mime: 'image/png', data: fixtures['image/png'] }]) }),
      analyzePdf(server, Buffer.from('not a document'), 'application/msword'),
      analyzeImage(server, 'image/png', Buffer.alloc(0)),
      analyzeImage(server, 'image/png', Buffer.from('not a png')),
      analyzeImage(server, 'image/png', Buffer.concat([fixtures['image/png'], Buffer.alloc(MAX_IMAGE_SIZE_BYTES)]))
    ])
    expect(responses.map((response) => response.statusCode)).toEqual([422, 422, 422, 422, 422, 422, 413])
    expect(responses[3].json<ApiErrorResponse>().error.code).toBe('UNSUPPORTED_FILE_TYPE')
    expect(responses[6].json<ApiErrorResponse>().error.code).toBe('FILE_TOO_LARGE')
    expect(client.requests).toHaveLength(0)
  })

  it('accepts a signed PDF, passes its MIME and bytes to Gemini, and stores it under an analysisId filename', async () => {
    const { server, client, userDataPath } = await createServer(); await configureKey(server)
    const response = await analyzePdf(server)
    expect(response.statusCode).toBe(200)
    const analysis = response.json<AssignmentAnalysis>()
    expect(client.requests[0].input).toEqual({ kind: 'pdf', mimeType: 'application/pdf', data: pdf })
    expect(analysis.sourceImageUrl).toBe(`http://127.0.0.1:3000/api/v1/assignment-analyses/${analysis.id}/source`)
    expect(await readFile(join(userDataPath, 'analysis-sources', `${analysis.id}.pdf`))).toEqual(pdf)
    expect(await readFile(join(userDataPath, 'analysis-sources', `${analysis.id}.pdf`), 'utf8')).toContain('日本語PDF')
  })

  it('uses the runtime API base URL for image and PDF/text source URLs', async () => {
    const baseUrl = 'http://127.0.0.1:4000/api/v1'
    const imageServer = await createServer(new FakeGeminiClient(), undefined, undefined, baseUrl)
    await configureKey(imageServer.server)
    const image = (await analyzeImage(imageServer.server)).json<AssignmentAnalysis>()
    expect(image.sourceImageUrl).toBe(`${baseUrl}/assignment-analyses/${image.id}/image`)

    const pdfServer = await createServer(new FakeGeminiClient(), undefined, undefined, baseUrl)
    await configureKey(pdfServer.server)
    const pdfAnalysis = (await analyzePdf(pdfServer.server)).json<AssignmentAnalysis>()
    expect(pdfAnalysis.sourceImageUrl).toBe(`${baseUrl}/assignment-analyses/${pdfAnalysis.id}/source`)
  })

  it('rejects empty, wrong-MIME, bad-signature, oversized, multiple, and PDF+image inputs', async () => {
    const { server, client } = await createServer(); await configureKey(server)
    const responses = await Promise.all([
      analyzePdf(server, Buffer.alloc(0)),
      analyzePdf(server, pdf, 'text/plain'),
      analyzePdf(server, Buffer.from('not-pdf')),
      analyzePdf(server, Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(MAX_IMAGE_SIZE_BYTES)])),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field: 'file', mime: 'application/pdf', data: pdf }, { field: 'file', mime: 'application/pdf', data: pdf }]) }),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipart([{ field: 'file', mime: 'application/pdf', data: pdf }, { field: 'image', mime: 'image/png', data: fixtures['image/png'] }]) })
    ])
    expect(responses.map((response) => response.statusCode)).toEqual([422, 422, 422, 413, 422, 422])
    expect(responses[1].json<ApiErrorResponse>().error.code).toBe('UNSUPPORTED_FILE_TYPE')
    expect(responses[2].json<ApiErrorResponse>().error.message).toContain('signature')
    expect(client.requests).toHaveLength(0)
  })

  it('accepts Japanese text and preserves newlines and full-width characters', async () => {
    const text = '情報セキュリティ演習\n提出期限：２０２６／０８／０８ ２３：５９\n提出方法：ＬＭＳ'
    const { server, client, userDataPath } = await createServer(); await configureKey(server)
    const response = await analyzeText(server, text)
    expect(response.statusCode).toBe(200)
    const analysis = response.json<AssignmentAnalysis>()
    expect(client.requests[0].input).toEqual({ kind: 'text', text })
    expect(await readFile(join(userDataPath, 'analysis-sources', `${analysis.id}.txt`), 'utf8')).toBe(text)
  })

  it('rejects missing, empty, whitespace-only, non-string, oversized, extra-source, and mixed multipart text', async () => {
    const { server, client } = await createServer(); await configureKey(server)
    const json = (payload: string) => server.inject({
      method: 'POST', url: '/api/v1/assignment-analyses', headers: { 'content-type': 'application/json' }, payload
    })
    const responses = await Promise.all([
      json('{}'), analyzeText(server, ''), analyzeText(server, ' \n\t　'), analyzeText(server, 42),
      analyzeText(server, 'あ'.repeat(MAX_ANALYSIS_TEXT_LENGTH + 1)),
      json(JSON.stringify({ text: '課題', file: 'also-present' })),
      server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', ...multipartWithFieldAndFile() })
    ])
    expect(responses.map((response) => response.statusCode)).toEqual([422, 422, 422, 422, 422, 422, 422])
    expect(responses[4].json<ApiErrorResponse>().error.message).toContain(String(MAX_ANALYSIS_TEXT_LENGTH))
    expect(client.requests).toHaveLength(0)
  })

  it('rejects unsupported Content-Type with the common error envelope', async () => {
    const { server } = await createServer(); await configureKey(server)
    const response = await server.inject({ method: 'POST', url: '/api/v1/assignment-analyses', headers: { 'content-type': 'text/plain' }, payload: '課題' })
    expect(response.statusCode).toBe(422)
    expect(response.json<ApiErrorResponse>().error.code).toBe('VALIDATION_ERROR')
  })

  it('does not call Gemini when the API key is not configured for any input kind', async () => {
    for (const invoke of [analyzeImage, analyzePdf, (server: FastifyInstance) => analyzeText(server, '課題')]) {
      const { server, client } = await createServer()
      const response = await invoke(server)
      expect(response.statusCode).toBe(409)
      expect(response.json<ApiErrorResponse>().error.code).toBe('API_KEY_NOT_CONFIGURED')
      expect(client.requests).toHaveLength(0)
    }
  })

  it.each(['image', 'pdf', 'text'] as const)('reuses the persisted %s source and preserves analysisId on retry', async (kind) => {
    const userDataPath = await tempUserData()
    const first = await createServer(new FakeGeminiClient(), userDataPath); await configureKey(first.server)
    const createdResponse = kind === 'image'
      ? await analyzeImage(first.server)
      : kind === 'pdf'
        ? await analyzePdf(first.server)
        : await analyzeText(first.server, '課題本文\n提出期限：２０２６／８／８')
    const created = createdResponse.json<AssignmentAnalysis>()
    await first.server.close(); servers.splice(servers.indexOf(first.server), 1)

    const retryClient = new FakeGeminiClient()
    const second = await createServer(retryClient, userDataPath)
    const response = await second.server.inject({ method: 'POST', url: `/api/v1/assignment-analyses/${created.id}/retry` })
    expect(response.statusCode).toBe(200)
    expect(response.json<AssignmentAnalysis>().id).toBe(created.id)
    expect(retryClient.requests).toHaveLength(1)
    expect(retryClient.requests[0].input.kind).toBe(kind)
  })

  it('retries a legacy version-1 image record without sourceKind', async () => {
    const userDataPath = await tempUserData()
    const id = '00000000-0000-4000-8000-000000000001'
    await mkdir(join(userDataPath, 'data'), { recursive: true })
    await mkdir(join(userDataPath, 'images'), { recursive: true })
    await writeFile(join(userDataPath, 'images', `${id}.png`), fixtures['image/png'])
    await writeFile(join(userDataPath, 'data', 'analyses.json'), JSON.stringify({
      version: 1,
      analyses: [{
        id, imageFileName: `${id}.png`, mimeType: 'image/png',
        createdAt: '2030-01-01T00:00:00.000Z', updatedAt: '2030-01-01T00:00:00.000Z',
        status: 'failed', result: null,
        error: { code: 'AI_ANALYSIS_FAILED', message: 'previous failure' }
      }]
    }))
    const { server, client } = await createServer(new FakeGeminiClient(), userDataPath)
    await configureKey(server)
    const response = await server.inject({ method: 'POST', url: `/api/v1/assignment-analyses/${id}/retry` })
    expect(response.statusCode).toBe(200)
    expect(response.json<AssignmentAnalysis>().id).toBe(id)
    expect(client.requests[0].input).toEqual({ kind: 'image', mimeType: 'image/png', data: fixtures['image/png'] })
  })

  it('keeps the persisted source after Gemini failure so the same analysis can be retried', async () => {
    const client = new FakeGeminiClient(); client.error = new GeminiClientError('service_unavailable')
    const { server, userDataPath } = await createServer(client); await configureKey(server)
    const sourceText = '失敗後にも残す課題本文'
    expect((await analyzeText(server, sourceText)).statusCode).toBe(503)
    const metadata = JSON.parse(await readFile(join(userDataPath, 'data', 'analyses.json'), 'utf8'))
    const id = metadata.analyses[0].id as string
    expect(await readFile(join(userDataPath, 'analysis-sources', `${id}.txt`), 'utf8')).toBe(sourceText)

    client.error = null
    const retry = await server.inject({ method: 'POST', url: `/api/v1/assignment-analyses/${id}/retry` })
    expect(retry.statusCode).toBe(200)
    expect(retry.json<AssignmentAnalysis>().id).toBe(id)
  })

  it('runs the same deadline normalization during retry', async () => {
    const client = new FakeGeminiClient()
    const fixedNow = () => new Date('2026-08-07T03:00:00.000Z')
    const { server } = await createServer(client, undefined, fixedNow); await configureKey(server)
    const created = (await analyzeText(server, '締切：8月8日')).json<AssignmentAnalysis>()

    client.response = validGeminiResponse({
      deadline: null,
      deadlineSourceText: '締切：8月8日',
      deadlineCandidates: []
    })
    const retry = await server.inject({ method: 'POST', url: `/api/v1/assignment-analyses/${created.id}/retry` })
    expect(retry.statusCode).toBe(200)
    expect(retry.json<AssignmentAnalysis>().result?.deadline).toBe('2026-08-08T23:59:00+09:00')
  })

  it('uses one shared structured-output validator for image, PDF, and text and never exposes raw responses', async () => {
    for (const [responseBody, code, status] of [
      [validGeminiResponse({ assignmentFound: false, title: null, subject: null, deadline: null, submissionMethod: null, description: null, deadlineCandidates: [] }), 'ASSIGNMENT_NOT_FOUND', 422],
      ['raw-secret-not-json', 'ANALYSIS_RESPONSE_INVALID', 502],
      [JSON.stringify({ assignmentFound: true, title: ['wrong'] }), 'ANALYSIS_RESPONSE_INVALID', 502]
    ] as const) {
      for (const kind of ['image', 'pdf', 'text'] as const) {
        const client = new FakeGeminiClient(); client.response = responseBody
        const { server } = await createServer(client); await configureKey(server)
        const response = kind === 'image' ? await analyzeImage(server) : kind === 'pdf' ? await analyzePdf(server) : await analyzeText(server, '資料本文')
        expect(response.statusCode).toBe(status)
        expect(response.json<ApiErrorResponse>().error.code).toBe(code)
        expect(response.body).not.toContain(responseBody)
      }
    }
  })

  it.each([
    ['invalid_key', 401, 'API_KEY_INVALID'], ['rate_limited', 429, 'AI_RATE_LIMITED'],
    ['timeout', 504, 'AI_TIMEOUT'], ['service_unavailable', 503, 'AI_SERVICE_UNAVAILABLE']
  ] as const)('maps Gemini %s failures without source data in the error', async (kind, status, code) => {
    const client = new FakeGeminiClient(); client.error = new GeminiClientError(kind)
    const { server } = await createServer(client); await configureKey(server)
    const sensitive = '本文に含まれる秘密の文字列'
    const response = await analyzeText(server, sensitive)
    expect(response.statusCode).toBe(status)
    expect(response.json<ApiErrorResponse>().error.code).toBe(code)
    expect(response.body).not.toContain(sensitive)
  })

  it('stores metadata without API keys, raw source text, raw responses, or original filenames', async () => {
    const { server, userDataPath } = await createServer(); await configureKey(server)
    const source = '保存されるがmetadataには入らない課題本文'
    const analysis = (await analyzeText(server, source)).json<AssignmentAnalysis>()
    const metadata = await readFile(join(userDataPath, 'data', 'analyses.json'), 'utf8')
    expect(metadata).not.toContain(TEST_KEY)
    expect(metadata).not.toContain(source)
    expect(metadata).not.toContain('assignmentFound')
    expect(metadata).not.toContain('untrusted')
    expect(JSON.parse(metadata).analyses[0]).toMatchObject({ id: analysis.id, status: 'completed', sourceKind: 'text', mimeType: 'text/plain' })
  })

  it('classifies local non-image source save failures without calling Gemini', async () => {
    const userDataPath = await tempUserData()
    await writeFile(join(userDataPath, 'analysis-sources'), 'blocks directory creation')
    const { server, client } = await createServer(new FakeGeminiClient(), userDataPath); await configureKey(server)
    const response = await analyzeText(server, '保存失敗テスト')
    expect(response.statusCode).toBe(500)
    expect(response.json<ApiErrorResponse>().error.code).toBe('STORAGE_WRITE_FAILED')
    expect(response.body).not.toContain(userDataPath)
    expect(client.requests).toHaveLength(0)
  })

  it('serves persisted image/source UUID paths and rejects traversal-shaped IDs', async () => {
    const { server } = await createServer(); await configureKey(server)
    const imageAnalysis = (await analyzeImage(server)).json<AssignmentAnalysis>()
    const image = await server.inject({ method: 'GET', url: `/api/v1/assignment-analyses/${imageAnalysis.id}/image` })
    expect(image.statusCode).toBe(200)
    expect(image.rawPayload).toEqual(fixtures['image/png'])
    const pdfAnalysis = (await analyzePdf(server)).json<AssignmentAnalysis>()
    const source = await server.inject({ method: 'GET', url: `/api/v1/assignment-analyses/${pdfAnalysis.id}/source` })
    expect(source.statusCode).toBe(200)
    expect(source.headers['content-type']).toContain('application/pdf')
    expect(source.rawPayload).toEqual(pdf)
    const traversal = await server.inject({ method: 'GET', url: '/api/v1/assignment-analyses/..%2Fsettings.json/source' })
    expect([404, 422]).toContain(traversal.statusCode)
  })

  it('does not overwrite corrupt analysis metadata', async () => {
    const userDataPath = await tempUserData()
    await mkdir(join(userDataPath, 'data'), { recursive: true })
    const filePath = join(userDataPath, 'data', 'analyses.json')
    await writeFile(filePath, '{ corrupt', 'utf8')
    await expect(createBackendServer({
      version: 'test',
      userDataPath,
      logger: false,
      apiBaseUrl: createRuntimeApiConfig(3000).baseUrl
    })).rejects.toThrow()
    expect(await readFile(filePath, 'utf8')).toBe('{ corrupt')
  })
})
