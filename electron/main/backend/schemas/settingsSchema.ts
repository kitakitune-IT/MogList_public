import { z } from 'zod'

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

export const settingsFileSchema = z
  .object({
    version: z.literal(1),
    geminiApiKey: encryptedGeminiApiKeySchema.optional()
  })
  .strict()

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

export type EncryptedGeminiApiKey = z.infer<typeof encryptedGeminiApiKeySchema>
export type SettingsFile = z.infer<typeof settingsFileSchema>
