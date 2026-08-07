import multipart from '@fastify/multipart'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { BACKEND_API_PREFIX, MAX_IMAGE_SIZE_BYTES } from '@shared/constants'
import { ApiError } from '@shared/types/api'
import {
  analysisIdParamsSchema,
  assignmentAnalysisTextInputSchema,
  MAX_ANALYSIS_TEXT_LENGTH
} from '../schemas/assignmentAnalysisSchema'
import type { AnalysisInput } from '../services/analysisInput'
import type { AssignmentAnalysisService } from '../services/assignmentAnalysisService'
import type { SupportedImageMimeType } from '../storage/analysisImageStore'

const allowedImageMimeTypes = new Set<SupportedImageMimeType>([
  'image/png',
  'image/jpeg',
  'image/webp'
])

export function registerAssignmentAnalysisRoutes(
  server: FastifyInstance,
  service: AssignmentAnalysisService
): void {
  server.register(multipart, {
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 2, fields: 1, parts: 3 },
    throwFileSizeLimit: true
  })

  const path = `${BACKEND_API_PREFIX}/assignment-analyses`
  server.post(path, async (request) => service.analyze(await readAnalysisInput(request)))

  server.post(`${path}/:analysisId/retry`, async (request) => {
    const parsed = analysisIdParamsSchema.safeParse(request.params)
    if (!parsed.success) throw validationError()
    return service.retry(parsed.data.analysisId)
  })

  server.get(`${path}/:analysisId/image`, async (request, reply) => {
    const parsed = analysisIdParamsSchema.safeParse(request.params)
    if (!parsed.success) throw validationError()
    const image = await service.getImage(parsed.data.analysisId)
    return reply.header('content-type', image.mimeType).header('cache-control', 'private, no-store').send(image.data)
  })

  server.get(`${path}/:analysisId/source`, async (request, reply) => {
    const parsed = analysisIdParamsSchema.safeParse(request.params)
    if (!parsed.success) throw validationError()
    const source = await service.getSource(parsed.data.analysisId)
    return reply.header('content-type', source.mimeType).header('cache-control', 'private, no-store').send(source.data)
  })
}

async function readAnalysisInput(request: FastifyRequest): Promise<AnalysisInput> {
  const contentType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase()
  if (request.isMultipart()) return readSingleFile(request)
  if (contentType === 'application/json') return readText(request.body)
  throw validationError('multipart/form-dataまたはapplication/jsonで送信してください。')
}

async function readSingleFile(request: FastifyRequest): Promise<AnalysisInput> {
  let input: AnalysisInput | null = null
  let sourceCount = 0
  try {
    for await (const part of request.parts()) {
      sourceCount += 1
      if (sourceCount > 1 || part.type !== 'file') {
        throw validationError('入力sourceは一件だけ送信してください。')
      }
      if (part.fieldname !== 'image' && part.fieldname !== 'file') {
        throw validationError('ファイルフィールド名はfileを使用してください。')
      }

      const data = await part.toBuffer()
      if (part.fieldname === 'image') {
        if (!allowedImageMimeTypes.has(part.mimetype as SupportedImageMimeType)) {
          throw unsupportedFile('legacy imageフィールドでは対応画像だけを送信してください。')
        }
        const mimeType = part.mimetype as SupportedImageMimeType
        validateImage(data, mimeType)
        input = { kind: 'image', data, mimeType }
        continue
      }

      if (allowedImageMimeTypes.has(part.mimetype as SupportedImageMimeType)) {
        const mimeType = part.mimetype as SupportedImageMimeType
        validateImage(data, mimeType)
        input = { kind: 'image', data, mimeType }
      } else if (part.mimetype === 'application/pdf') {
        validatePdf(data)
        input = { kind: 'pdf', data, mimeType: 'application/pdf' }
      } else {
        throw unsupportedFile('対応していないファイル形式です。')
      }
    }
  } catch (error) {
    if (hasErrorCode(error, 'FST_REQ_FILE_TOO_LARGE')) {
      throw new ApiError({ code: 'FILE_TOO_LARGE', message: 'ファイルサイズは10MB以下にしてください。' })
    }
    if (
      hasErrorCode(error, 'FST_FILES_LIMIT') ||
      hasErrorCode(error, 'FST_FIELDS_LIMIT') ||
      hasErrorCode(error, 'FST_PARTS_LIMIT') ||
      hasErrorCode(error, 'FST_INVALID_MULTIPART_CONTENT_TYPE')
    ) {
      throw validationError('入力sourceは一件だけ送信してください。')
    }
    throw error
  }
  if (!input || sourceCount !== 1) throw validationError('ファイルを一件送信してください。')
  return input
}

function readText(body: unknown): AnalysisInput {
  if (typeof body !== 'object' || body === null || !('text' in body)) {
    throw validationError('textを指定してください。')
  }
  const text = (body as { text?: unknown }).text
  if (typeof text !== 'string') throw validationError('textは文字列で指定してください。')
  if (text.trim().length === 0) throw validationError('空のtextは解析できません。')
  if (text.length > MAX_ANALYSIS_TEXT_LENGTH) {
    throw validationError(`textは${MAX_ANALYSIS_TEXT_LENGTH}文字以下にしてください。`)
  }
  const parsed = assignmentAnalysisTextInputSchema.safeParse(body)
  if (!parsed.success) throw validationError('入力sourceは一件だけ指定してください。')
  return { kind: 'text', text: parsed.data.text }
}

function validateImage(data: Buffer, mimeType: SupportedImageMimeType): void {
  if (data.length === 0 || !matchesImageSignature(data, mimeType)) {
    throw new ApiError({ code: 'INVALID_IMAGE', message: '画像データを確認できませんでした。' })
  }
}

function validatePdf(data: Buffer): void {
  if (data.length === 0) throw validationError('空のPDFは解析できません。')
  if (data.length < 5 || data.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw validationError('PDF signatureを確認できませんでした。')
  }
}

function matchesImageSignature(data: Buffer, mimeType: SupportedImageMimeType): boolean {
  if (mimeType === 'image/png') {
    return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  }
  if (mimeType === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  return data.length >= 12 && data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP'
}

function unsupportedFile(message: string): ApiError {
  return new ApiError({ code: 'UNSUPPORTED_FILE_TYPE', message })
}

function validationError(message = '入力内容を確認してください。'): ApiError {
  return new ApiError({ code: 'VALIDATION_ERROR', message })
}

function hasErrorCode(error: unknown, code: string): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  return error.code === code
}
