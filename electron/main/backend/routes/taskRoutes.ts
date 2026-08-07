import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'
import { BACKEND_API_PREFIX } from '@shared/constants'
import { ApiError } from '@shared/types/api'
import {
  createTaskSchema,
  taskIdParamsSchema,
  taskListQuerySchema,
  updateTaskSchema,
  updateTaskStatusSchema
} from '../schemas/taskSchema'
import { TaskService } from '../services/taskService'
import { TaskStatusSummaryService } from '../services/taskStatusSummaryService'

export async function registerTaskRoutes(
  server: FastifyInstance,
  taskService: TaskService,
  taskStatusSummaryService: TaskStatusSummaryService
): Promise<void> {
  const tasksPath = `${BACKEND_API_PREFIX}/tasks`

  server.post(tasksPath, async (request, reply) => {
    const input = parse(createTaskSchema, request.body)
    const task = await taskService.create(input)
    return reply.code(201).send(task)
  })

  server.get(tasksPath, async (request) => {
    const query = parse(taskListQuerySchema, request.query)
    return taskService.list(query)
  })

  // Register the static route before /:taskId and keep the response fully
  // resolved so the mascot does not need to duplicate threshold logic.
  server.get(`${tasksPath}/status-summary`, async () => taskStatusSummaryService.get())

  server.get(`${tasksPath}/:taskId`, async (request) => {
    const { taskId } = parse(taskIdParamsSchema, request.params)
    return taskService.get(taskId)
  })

  server.patch(`${tasksPath}/:taskId`, async (request) => {
    const { taskId } = parse(taskIdParamsSchema, request.params)
    const input = parse(updateTaskSchema, request.body)
    return taskService.update(taskId, input)
  })

  server.delete(`${tasksPath}/:taskId`, async (request, reply) => {
    const { taskId } = parse(taskIdParamsSchema, request.params)
    await taskService.delete(taskId)
    return sendNoContent(reply)
  })

  server.patch(`${tasksPath}/:taskId/status`, async (request) => {
    const { taskId } = parse(taskIdParamsSchema, request.params)
    const { status } = parse(updateTaskStatusSchema, request.body)
    return taskService.updateStatus(taskId, status)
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
