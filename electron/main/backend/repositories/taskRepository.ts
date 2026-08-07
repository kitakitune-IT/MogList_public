import type { Task } from '@shared/types/api'
import {
  AtomicJsonStore,
  type AtomicJsonStoreRecoveryNotice
} from '../storage/atomicJsonStore'
import { migrateTaskFile, taskFileSchema, type TaskFile } from '../schemas/taskSchema'

export interface TaskRepositoryOptions {
  onRecovered?: (notice: AtomicJsonStoreRecoveryNotice) => void
}

export class TaskRepository {
  private readonly store: AtomicJsonStore<TaskFile>
  private tasks: Task[] = []
  private initializePromise: Promise<void> | null = null
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(filePath: string, options: TaskRepositoryOptions = {}) {
    this.store = new AtomicJsonStore(
      filePath,
      taskFileSchema,
      () => ({ version: 2, tasks: [] }),
      {
        migrate: migrateTaskFile,
        recovery: { dataType: 'tasks', onRecovered: options.onRecovered }
      }
    )
  }

  initialize(): Promise<void> {
    if (!this.initializePromise) {
      this.initializePromise = this.store.initialize().then((document) => {
        this.tasks = structuredClone(document.tasks)
      })
    }
    return this.initializePromise
  }

  async list(): Promise<Task[]> {
    await this.initialize()
    await this.mutationQueue
    return structuredClone(this.tasks)
  }

  async findById(taskId: string): Promise<Task | undefined> {
    const tasks = await this.list()
    return tasks.find((task) => task.id === taskId)
  }

  insert(task: Task): Promise<Task> {
    return this.mutate((tasks) => ({ tasks: [task, ...tasks], result: task }))
  }

  update(taskId: string, updater: (task: Task) => Task): Promise<Task | undefined> {
    return this.mutate((tasks) => {
      const index = tasks.findIndex((task) => task.id === taskId)
      if (index === -1) return { tasks, result: undefined, persist: false }

      const updated = updater(structuredClone(tasks[index]))
      const nextTasks = [...tasks]
      nextTasks[index] = updated
      return { tasks: nextTasks, result: updated }
    })
  }

  remove(taskId: string): Promise<boolean> {
    return this.mutate((tasks) => {
      const nextTasks = tasks.filter((task) => task.id !== taskId)
      const removed = nextTasks.length !== tasks.length
      return { tasks: nextTasks, result: removed, persist: removed }
    })
  }

  async flush(): Promise<void> {
    await this.initializePromise
    await this.mutationQueue
    await this.store.flush()
  }

  private mutate<TResult>(
    mutation: (tasks: Task[]) => { tasks: Task[]; result: TResult; persist?: boolean }
  ): Promise<TResult> {
    let result: TResult
    const operation = this.mutationQueue
      .catch(() => undefined)
      .then(async () => {
        await this.initialize()
        const outcome = mutation(structuredClone(this.tasks))
        result = outcome.result
        if (outcome.persist === false) return

        await this.store.write({ version: 2, tasks: outcome.tasks })
        this.tasks = structuredClone(outcome.tasks)
      })

    this.mutationQueue = operation
    return operation.then(() => structuredClone(result!))
  }
}

