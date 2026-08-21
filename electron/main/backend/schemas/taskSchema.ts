import { z } from 'zod'

const isoDateTimeSchema = z.string().datetime({ offset: true })
const optionalText = (max: number) => z.string().trim().max(max)

export const apiErrorCodeSchema = z.enum([
  'NETWORK_ERROR',
  'SERVER_UNAVAILABLE',
  'UNSUPPORTED_FILE_TYPE',
  'FILE_TOO_LARGE',
  'OCR_FAILED',
  'DEADLINE_NOT_DETECTED',
  'AI_ANALYSIS_FAILED',
  'TASK_CREATE_FAILED',
  'STORAGE_READ_FAILED',
  'STORAGE_WRITE_FAILED',
  'API_KEY_STORAGE_UNAVAILABLE',
  'API_KEY_STORAGE_READ_FAILED',
  'API_KEY_STORAGE_WRITE_FAILED',
  'API_KEY_NOT_CONFIGURED',
  'API_KEY_INVALID',
  'AI_RATE_LIMITED',
  'AI_TIMEOUT',
  'AI_SERVICE_UNAVAILABLE',
  'INVALID_IMAGE',
  'ASSIGNMENT_NOT_FOUND',
  'ANALYSIS_RESPONSE_INVALID',
  'CALENDAR_SYNC_FAILED',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'UNAUTHORIZED',
  'UNKNOWN_ERROR'
])

export const apiErrorInfoSchema = z
  .object({
    code: apiErrorCodeSchema,
    message: z.string(),
    details: z.record(z.unknown()).optional()
  })
  .strict()

export const taskSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(100),
    subject: z.string().max(50).nullable(),
    deadline: isoDateTimeSchema,
    submissionMethod: z.string().max(200).nullable(),
    description: z.string().max(2000).nullable(),
    status: z.enum(['incomplete', 'completed']),
    sourceImageUrl: z.string().min(1).nullable(),
    sourceImageName: z.string().min(1).nullable(),
    analysisId: z.string().min(1).nullable(),
    confidence: z.enum(['high', 'medium', 'low']).nullable(),
    calendarSync: z
      .object({
        status: z.enum(['not_synced', 'synced', 'failed']),
        provider: z.string().optional(),
        eventUrl: z.string().nullable().optional(),
        syncedAt: isoDateTimeSchema.nullable().optional(),
        error: apiErrorInfoSchema.nullable().optional()
      })
      .strict()
      .nullable(),
    createdAt: isoDateTimeSchema,
    updatedAt: isoDateTimeSchema
  })
  .strict()

export const taskFileVersion1Schema = z
  .object({
    version: z.literal(1),
    tasks: z.array(taskSchema.partial({ sourceImageName: true }))
  })
  .strict()

export const taskFileSchema = z
  .object({
    version: z.literal(2),
    tasks: z.array(taskSchema)
  })
  .strict()

const storedTaskFileSchema = z.discriminatedUnion('version', [
  taskFileVersion1Schema,
  taskFileSchema
])

export interface TaskFileMigration {
  value: TaskFile
  migrated: boolean
}

export function migrateTaskFile(value: unknown): TaskFileMigration {
  const storedDocument = storedTaskFileSchema.parse(value)
  if (storedDocument.version === 2) {
    return { value: storedDocument, migrated: false }
  }

  const migratedDocument = taskFileSchema.parse({
    version: 2,
    tasks: storedDocument.tasks.map((task) => ({
      ...task,
      sourceImageName: task.sourceImageName ?? null
    }))
  })
  return { value: migratedDocument, migrated: true }
}

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    subject: optionalText(50).optional(),
    deadline: isoDateTimeSchema,
    submissionMethod: optionalText(200).optional(),
    description: optionalText(2000).optional(),
    sourceImageUrl: z.string().min(1).optional(),
    sourceImageName: z.string().min(1).optional(),
    analysisId: z.string().min(1).optional()
  })
  .strict()

export const updateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(100).optional(),
    subject: optionalText(50).nullable().optional(),
    deadline: isoDateTimeSchema.optional(),
    submissionMethod: optionalText(200).nullable().optional(),
    description: optionalText(2000).nullable().optional(),
    sourceImageUrl: z.string().min(1).nullable().optional(),
    sourceImageName: z.string().min(1).nullable().optional(),
    analysisId: z.string().min(1).nullable().optional()
  })
  .strict()

export const taskIdParamsSchema = z.object({ taskId: z.string().uuid() }).strict()

export const updateTaskStatusSchema = z
  .object({ status: z.enum(['incomplete', 'completed']) })
  .strict()

export const taskListQuerySchema = z
  .object({
    filter: z
      .enum(['all', 'incomplete', 'upcoming', 'completed', 'overdue', 'dueSoon', 'today', 'thisWeek'])
      .default('all'),
    sort: z.enum(['deadlineAsc', 'createdAtDesc', 'subject']).default('deadlineAsc'),
    search: z.string().optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).default(50)
  })
  .strict()

export const taskStatusSummarySchema = z
  .object({
    status: z.enum(['empty', 'few', 'many', 'urgent']),
    counts: z
      .object({
        incomplete: z.number().int().min(0),
        dueWithin24Hours: z.number().int().min(0)
      })
      .strict()
  })
  .strict()

export type TaskFile = z.infer<typeof taskFileSchema>
export type TaskStatusSummary = z.infer<typeof taskStatusSummarySchema>
