import multipart from '@fastify/multipart'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { BACKEND_API_PREFIX, MAX_IMAGE_SIZE_BYTES } from '@shared/constants'
import { ApiError } from '@shared/types/api'
import { analysisIdParamsSchema } from '../schemas/assignmentAnalysisSchema'
import type { AssignmentAnalysisService, UploadedAnalysisImage } from '../services/assignmentAnalysisService'
import type { SupportedImageMimeType } from '../storage/analysisImageStore'

const allowedMimeTypes = new Set<SupportedImageMimeType>([
  'image/png',
  'image/jpeg',
  'image/webp'
])

export function registerAssignmentAnalysisRoutes(
  server: FastifyInstance,
  service: AssignmentAnalysisService
): void {
  server.register(multipart, {
    limits: { fileSize: MAX_IMAGE_SIZE_BYTES, files: 2, fields: 0, parts: 2 },
    throwFileSizeLimit: true
  })

  const path = `${BACKEND_API_PREFIX}/assignment-analyses`
  server.post(path, async (request) => service.analyze(await readSingleImage(request)))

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
}

async function readSingleImage(request: FastifyRequest): Promise<UploadedAnalysisImage> {
  if (!request.isMultipart()) throw invalidImage('画像をmultipart/form-dataで送信してください。')
  let image: UploadedAnalysisImage | null = null
  let fileCount = 0
  try {
    for await (const part of request.parts()) {
      if (part.type !== 'file') throw invalidImage('画像以外の項目は送信できません。')
      fileCount += 1
      const data = await part.toBuffer()
      if (part.fieldname !== 'image') throw invalidImage('画像フィールド名が正しくありません。')
      if (fileCount > 1) throw invalidImage('画像は一件だけ送信してください。')
      if (!allowedMimeTypes.has(part.mimetype as SupportedImageMimeType)) {
        throw new ApiError({ code: 'UNSUPPORTED_FILE_TYPE', message: '対応していない画像形式です。' })
      }
      const mimeType = part.mimetype as SupportedImageMimeType
      if (data.length === 0 || !matchesSignature(data, mimeType)) {
        throw invalidImage('画像データを確認できませんでした。')
      }
      image = { data, mimeType }
    }
  } catch (error) {
    if (hasErrorCode(error, 'FST_REQ_FILE_TOO_LARGE')) {
      throw new ApiError({ code: 'FILE_TOO_LARGE', message: '画像サイズは10MB以下にしてください。' })
    }
    if (
      hasErrorCode(error, 'FST_FILES_LIMIT') ||
      hasErrorCode(error, 'FST_FIELDS_LIMIT') ||
      hasErrorCode(error, 'FST_PARTS_LIMIT') ||
      hasErrorCode(error, 'FST_INVALID_MULTIPART_CONTENT_TYPE')
    ) throw invalidImage('画像は一件だけ送信してください。')
    throw error
  }
  if (!image || fileCount !== 1) throw invalidImage('画像を一件送信してください。')
  return image
}

function matchesSignature(data: Buffer, mimeType: SupportedImageMimeType): boolean {
  if (mimeType === 'image/png') {
    return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  }
  if (mimeType === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  return data.length >= 12 && data.subarray(0, 4).toString('ascii') === 'RIFF' && data.subarray(8, 12).toString('ascii') === 'WEBP'
}

function invalidImage(message: string): ApiError {
  return new ApiError({ code: 'INVALID_IMAGE', message })
}

function validationError(): ApiError {
  return new ApiError({ code: 'VALIDATION_ERROR', message: '入力内容を確認してください。' })
}

function hasErrorCode(error: unknown, code: string): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) return false
  return error.code === code
}
