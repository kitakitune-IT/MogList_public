import { z } from 'zod'
import { DEFAULT_BACKEND_PORT } from '@shared/constants'

const base64Schema = z
  .string()
  .min(1)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)

export const encryptedGeminiApiKeySchema = z
  .object({
    encryptedValue: base64Schema,
    lastFour: z.string().min(1).max(4),
    updatedAt: z.string().datetime({ offset: true })
  })
  .strict()

const settingsFileV1Schema = z
  .object({
    version: z.literal(1),
    geminiApiKey: encryptedGeminiApiKeySchema.optional()
  })
  .strict()

export const apiPortSchema = z.number().int().min(1024).max(65535)

export const settingsFileSchema = z
  .object({
    version: z.literal(2),
    apiPort: apiPortSchema,
    geminiApiKey: encryptedGeminiApiKeySchema.optional()
  })
  .strict()

const settingsFileV2WithoutPortSchema = z
  .object({
    version: z.literal(2),
    geminiApiKey: encryptedGeminiApiKeySchema.optional()
  })
  .strict()

export function createDefaultSettingsFile(): SettingsFile {
  return { version: 2, apiPort: DEFAULT_BACKEND_PORT }
}

export function migrateSettingsFile(value: unknown): {
  value: SettingsFile
  migrated: boolean
} {
  const v1 = settingsFileV1Schema.safeParse(value)
  if (v1.success) {
    return {
      value: {
        version: 2,
        apiPort: DEFAULT_BACKEND_PORT,
        ...(v1.data.geminiApiKey ? { geminiApiKey: v1.data.geminiApiKey } : {})
      },
      migrated: true
    }
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    'version' in value &&
    value.version === 2 &&
    !Object.prototype.hasOwnProperty.call(value, 'apiPort')
  ) {
    const missingPort = settingsFileV2WithoutPortSchema.parse(value)
    return {
      value: {
        version: 2,
        apiPort: DEFAULT_BACKEND_PORT,
        ...(missingPort.geminiApiKey ? { geminiApiKey: missingPort.geminiApiKey } : {})
      },
      migrated: true
    }
  }

  return { value: settingsFileSchema.parse(value), migrated: false }
}

const apiKeySchema = z
  .string()
  .max(512)
  .superRefine((value, context) => {
    if (/[\u0000-\u001f\u007f]/.test(value)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'APIキーに制御文字や改行は使用できません。'
      })
    }
  })
  .transform((value) => value.trim())
  .pipe(z.string().min(16).max(512))

export const saveGeminiApiKeySchema = z.object({ apiKey: apiKeySchema }).strict()
export const saveApiPortSchema = z.object({ apiPort: apiPortSchema }).strict()

export type EncryptedGeminiApiKey = z.infer<typeof encryptedGeminiApiKeySchema>
export type SettingsFile = z.infer<typeof settingsFileSchema>
