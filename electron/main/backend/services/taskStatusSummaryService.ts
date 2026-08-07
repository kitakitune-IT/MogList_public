import type { Task } from '@shared/types/api'
import type { TaskStatusSummary } from '../schemas/taskSchema'

export const URGENT_WINDOW_MS = 24 * 60 * 60 * 1000

export type TaskStatusSummarySource = Pick<Task, 'status'> & {
  deadline: string | null
}

export interface TaskStatusSummaryRepository {
  list(): Promise<TaskStatusSummarySource[]>
}

export class TaskStatusSummaryService {
  constructor(
    private readonly repository: TaskStatusSummaryRepository,
    private readonly now: () => Date = () => new Date()
  ) {}

  async get(): Promise<TaskStatusSummary> {
    return calculateTaskStatusSummary(await this.repository.list(), this.now())
  }
}

export function calculateTaskStatusSummary(
  tasks: readonly TaskStatusSummarySource[],
  now: Date
): TaskStatusSummary {
  const nowMs = now.getTime()
  const incompleteTasks = tasks.filter((task) => task.status === 'incomplete')
  const dueWithin24Hours = incompleteTasks.filter((task) => {
    if (task.deadline === null) return false
    const deadlineMs = Date.parse(task.deadline)
    if (!Number.isFinite(deadlineMs)) return false
    const remainingMs = deadlineMs - nowMs
    return remainingMs >= 0 && remainingMs <= URGENT_WINDOW_MS
  }).length

  const incomplete = incompleteTasks.length
  const status: TaskStatusSummary['status'] =
    dueWithin24Hours > 0
      ? 'urgent'
      : incomplete === 0
        ? 'empty'
        : incomplete <= 3
          ? 'few'
          : 'many'

  return { status, counts: { incomplete, dueWithin24Hours } }
}
