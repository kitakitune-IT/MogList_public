import { randomUUID } from 'node:crypto'
import {
  ApiError,
  type CreateTaskInput,
  type Task,
  type TaskListQuery,
  type TaskListResponse,
  type TaskStatus,
  type UpdateTaskInput
} from '@shared/types/api'
import { TaskRepository } from '../repositories/taskRepository'
import { taskEvents } from '../taskEvents'
import { URGENT_WINDOW_MS } from './taskStatusSummaryService'

export class TaskService {
  constructor(private readonly repository: TaskRepository) {}

  async create(input: CreateTaskInput): Promise<Task> {
    const now = new Date().toISOString()
    const task: Task = {
      id: randomUUID(),
      title: input.title,
      subject: input.subject ?? null,
      deadline: input.deadline,
      submissionMethod: input.submissionMethod ?? null,
      description: input.description ?? null,
      status: 'incomplete',
      sourceImageUrl: input.sourceImageUrl ?? null,
      sourceImageName: input.sourceImageName ?? null,
      analysisId: input.analysisId ?? null,
      confidence: null,
      calendarSync: { status: 'not_synced' },
      createdAt: now,
      updatedAt: now
    }
    const inserted = await this.repository.insert(task)
    taskEvents.emit('changed')
    return inserted
  }

  async list(
    query: Required<Omit<TaskListQuery, 'search'>> & { search?: string }
  ): Promise<TaskListResponse> {
    let tasks = await this.repository.list()
    const now = new Date()

    if (query.filter !== 'all') {
      tasks = tasks.filter((task) => matchesFilter(task, query.filter, now))
    }

    if (query.search) {
      const search = query.search.toLowerCase()
      tasks = tasks.filter(
        (task) =>
          task.title.toLowerCase().includes(search) ||
          (task.subject ?? '').toLowerCase().includes(search) ||
          (task.description ?? '').toLowerCase().includes(search)
      )
    }

    tasks.sort((a, b) => {
      if (query.sort === 'deadlineAsc') return a.deadline.localeCompare(b.deadline)
      if (query.sort === 'createdAtDesc') return b.createdAt.localeCompare(a.createdAt)
      return (a.subject ?? '').localeCompare(b.subject ?? '')
    })

    const total = tasks.length
    const start = (query.page - 1) * query.pageSize
    return {
      tasks: tasks.slice(start, start + query.pageSize),
      total,
      page: query.page,
      pageSize: query.pageSize
    }
  }

  async get(taskId: string): Promise<Task> {
    const task = await this.repository.findById(taskId)
    if (!task) throw taskNotFound()
    return task
  }

  async update(taskId: string, input: UpdateTaskInput): Promise<Task> {
    const updated = await this.repository.update(taskId, (task) => {
      const patch: UpdateTaskInput = {}
      for (const key of updateableFields) {
        if (Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined) {
          Object.assign(patch, { [key]: input[key] })
        }
      }
      return {
        ...task,
        ...patch,
        id: task.id,
        createdAt: task.createdAt,
        updatedAt: new Date().toISOString()
      }
    })
    if (!updated) throw taskNotFound()
    taskEvents.emit('changed')
    return updated
  }

  async updateStatus(taskId: string, status: TaskStatus): Promise<Task> {
    const updated = await this.repository.update(taskId, (task) => ({
      ...task,
      status,
      updatedAt: new Date().toISOString()
    }))
    if (!updated) throw taskNotFound()
    taskEvents.emit('changed')
    return updated
  }

  async delete(taskId: string): Promise<void> {
    if (!(await this.repository.remove(taskId))) throw taskNotFound()
    taskEvents.emit('changed')
  }
}

const updateableFields: readonly (keyof UpdateTaskInput)[] = [
  'title',
  'subject',
  'deadline',
  'submissionMethod',
  'description',
  'sourceImageUrl',
  'sourceImageName',
  'analysisId'
]

function taskNotFound(): ApiError {
  return new ApiError({ code: 'NOT_FOUND', message: '課題が見つかりませんでした。' })
}

function matchesFilter(
  task: Task,
  filter: NonNullable<TaskListQuery['filter']>,
  now: Date
): boolean {
  switch (filter) {
    case 'incomplete':
      return task.status === 'incomplete'
    case 'completed':
      return task.status === 'completed'
    case 'overdue':
      return task.status === 'incomplete' && new Date(task.deadline) < now
    case 'upcoming':
      // 画面上の「未完了」タブ
      return isPending(task, now)
    case 'dueSoon': {
      // 「24時間以内」は、まだ締切を過ぎていないものだけを指す(期限切れとは排他)。
      // 下限を入れないと期限切れタスクまで24時間以内として数えてしまい、
      // status-summaryの`dueWithin24Hours`と食い違っていた
      if (!isPending(task, now)) return false
      return new Date(task.deadline).getTime() - now.getTime() <= URGENT_WINDOW_MS
    }
    case 'today':
      return isPending(task, now) && isSameLocalDate(new Date(task.deadline), now)
    case 'thisWeek': {
      if (!isPending(task, now)) return false
      const deadline = new Date(task.deadline)
      const start = startOfLocalWeek(now)
      const end = new Date(start)
      end.setDate(end.getDate() + 7)
      return deadline >= start && deadline < end
    }
    default:
      return true
  }
}

/**
 * 「まだ間に合う(未完了かつ締切前)」タスクかどうか。
 * 残り作業を表すフィルタ(upcoming/dueSoon/today/thisWeek)は、すべてこれを土台にする。
 * 期限切れは専用の`overdue`フィルタだけで数え、同じタスクが複数のタブで
 * 二重に数えられないようにするため(「今週締切1件のはずが2件」の原因だった)。
 */
function isPending(task: Task, now: Date): boolean {
  return task.status === 'incomplete' && new Date(task.deadline) >= now
}

function isSameLocalDate(left: Date, right: Date): boolean {
  return (
    left.getFullYear() === right.getFullYear() &&
    left.getMonth() === right.getMonth() &&
    left.getDate() === right.getDate()
  )
}

function startOfLocalWeek(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const daysSinceMonday = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - daysSinceMonday)
  return start
}
