import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { BACKEND_API_PREFIX } from '@shared/constants'
import { ApiError } from '@shared/types/api'
import { saveGeminiApiKeySchema } from '../schemas/settingsSchema'
import type { GeminiApiKeyProvider } from '../services/geminiApiKeyProvider'

export async function registerSettingsRoutes(
  server: FastifyInstance,
  apiKeyProvider: GeminiApiKeyProvider
): Promise<void> {
  const path = `${BACKEND_API_PREFIX}/settings/gemini-api-key`

  server.get(path, async () => apiKeyProvider.getStatus())

  server.put(path, async (request) => {
    const { apiKey } = parse(saveGeminiApiKeySchema, request.body)
    return apiKeyProvider.save(apiKey)
  })

  server.delete(path, async (_request, reply) => {
    await apiKeyProvider.delete()
    return sendNoContent(reply)
  })
}

function parse<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  value: unknown
): z.output<TSchema> {
  const result = schema.safeParse(value)
  if (result.success) return result.data

  throw new ApiError({
    code: 'VALIDATION_ERROR',
    message: '入力内容を確認してください。',
    details: {
      issues: result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message
      }))
    }
  })
}

function sendNoContent(reply: FastifyReply): FastifyReply {
  return reply.code(204).send()
}

