import { z } from 'zod'
import { apiErrorInfoSchema } from './taskSchema'

const confidenceSchema = z.enum(['high', 'medium', 'low'])
const fieldSchema = z.enum([
  'title',
  'subject',
  'deadline',
  'submissionMethod',
  'description'
])
const nullableText = (max: number) => z.string().trim().min(1).max(max).nullable()
const nullableSourceText = (max: number) => z
  .string()
  .max(max)
  .refine((value) => value.trim().length > 0)
  .nullable()
const isoDateTime = z.string().datetime({ offset: true })

export const MAX_ANALYSIS_TEXT_LENGTH = 100_000

export const assignmentAnalysisTextInputSchema = z
  .object({
    text: z
      .string()
      .max(MAX_ANALYSIS_TEXT_LENGTH)
      .refine((value) => value.trim().length > 0)
  })
  .strict()

export const geminiAssignmentOutputSchema = z
  .object({
    assignmentFound: z.boolean(),
    title: nullableText(300),
    subject: nullableText(200),
    deadline: isoDateTime.nullable(),
    deadlineSourceText: nullableSourceText(1000),
    deadlineCandidates: z.array(
      z.object({ deadline: isoDateTime, confidence: confidenceSchema }).strict()
    ).max(10),
    submissionMethod: nullableText(500),
    description: nullableText(5000),
    overallConfidence: confidenceSchema,
    fieldConfidence: z
      .object({
        title: confidenceSchema,
        subject: confidenceSchema,
        deadline: confidenceSchema,
        submissionMethod: confidenceSchema,
        description: confidenceSchema
      })
      .strict(),
    ambiguousFields: z.array(
      z
        .object({
          field: fieldSchema,
          reason: z.string().trim().min(1).max(1000),
          candidates: z.array(z.string().trim().min(1).max(500)).max(10)
        })
        .strict()
    ).max(20)
  })
  .strict()

export const assignmentAnalysisResultSchema = geminiAssignmentOutputSchema
  .omit({ assignmentFound: true, deadlineSourceText: true })
  .extend({
    ambiguousFields: z.array(
      z
        .object({
          field: fieldSchema,
          reason: z.string().trim().min(1).max(1000),
          candidates: z.array(z.string().trim().min(1).max(500)).max(10).optional()
        })
        .strict()
    ).max(20),
    duplicateCandidates: z
      .array(
        z
          .object({
            taskId: z.string(),
            title: z.string(),
            subject: z.string().nullable(),
            deadline: isoDateTime.nullable(),
            similarity: z.number().min(0).max(1)
          })
          .strict()
      )
      .max(0)
  })
  .strict()

export const analysisIdParamsSchema = z.object({ analysisId: z.string().uuid() }).strict()

export const analysisRecordSchema = z
  .object({
    id: z.string().uuid(),
    // Kept as imageFileName so existing version-1 image records remain readable.
    // For new non-image records it stores the equally UUID-based source filename.
    imageFileName: z.string().regex(/^[0-9a-f-]{36}\.(?:png|jpg|webp|pdf|txt)$/),
    sourceKind: z.enum(['image', 'pdf', 'text']).optional(),
    mimeType: z.enum([
      'image/png',
      'image/jpeg',
      'image/webp',
      'application/pdf',
      'text/plain'
    ]),
    createdAt: isoDateTime,
    updatedAt: isoDateTime,
    status: z.enum(['completed', 'failed', 'processing']),
    result: assignmentAnalysisResultSchema.nullable(),
    error: apiErrorInfoSchema.nullable()
  })
  .strict()

export const analysisFileSchema = z
  .object({ version: z.literal(1), analyses: z.array(analysisRecordSchema) })
  .strict()

export type GeminiAssignmentOutput = z.infer<typeof geminiAssignmentOutputSchema>
export type AnalysisRecord = z.infer<typeof analysisRecordSchema>
export type AnalysisFile = z.infer<typeof analysisFileSchema>

export const GEMINI_ASSIGNMENT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'assignmentFound',
    'title',
    'subject',
    'deadline',
    'deadlineSourceText',
    'deadlineCandidates',
    'submissionMethod',
    'description',
    'overallConfidence',
    'fieldConfidence',
    'ambiguousFields'
  ],
  properties: {
    assignmentFound: { type: 'boolean' },
    title: { type: ['string', 'null'] },
    subject: { type: ['string', 'null'] },
    deadline: { type: ['string', 'null'], format: 'date-time' },
    deadlineSourceText: { type: ['string', 'null'] },
    deadlineCandidates: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['deadline', 'confidence'],
        properties: {
          deadline: { type: 'string', format: 'date-time' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] }
        }
      }
    },
    submissionMethod: { type: ['string', 'null'] },
    description: { type: ['string', 'null'] },
    overallConfidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    fieldConfidence: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'subject', 'deadline', 'submissionMethod', 'description'],
      properties: Object.fromEntries(
        ['title', 'subject', 'deadline', 'submissionMethod', 'description'].map((field) => [
          field,
          { type: 'string', enum: ['high', 'medium', 'low'] }
        ])
      )
    },
    ambiguousFields: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['field', 'reason', 'candidates'],
        properties: {
          field: {
            type: 'string',
            enum: ['title', 'subject', 'deadline', 'submissionMethod', 'description']
          },
          reason: { type: 'string' },
          candidates: { type: 'array', items: { type: 'string' } }
        }
      }
    }
  }
} as const
