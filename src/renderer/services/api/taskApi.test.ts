import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task, UpdateTaskInput } from '@shared/types/api'

const dependencies = vi.hoisted(() => ({
  mode: { useMockApi: false },
  httpClient: {
    post: vi.fn(),
    get: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn()
  },
  mockHandlers: {
    mockCreateTask: vi.fn(),
    mockDeleteTask: vi.fn(),
    mockGetTask: vi.fn(),
    mockGetTasks: vi.fn(),
    mockUpdateTask: vi.fn(),
    mockUpdateTaskStatus: vi.fn()
  }
}))

vi.mock('./client', () => ({
  get USE_MOCK_API() {
    return dependencies.mode.useMockApi
  },
  httpClient: dependencies.httpClient
}))

vi.mock('@renderer/mocks/handlers/taskHandlers', () => dependencies.mockHandlers)

import { deleteTask, updateTask, updateTaskStatus } from './taskApi'

const task: Task = {
  id: 'e767515c-e805-4654-a844-c2c9e94ee8d8',
  title: '更新後の課題',
  subject: null,
  deadline: '2030-08-08T23:59:00+09:00',
  submissionMethod: null,
  description: null,
  status: 'incomplete',
  sourceImageUrl: null,
  sourceImageName: null,
  analysisId: null,
  confidence: null,
  calendarSync: { status: 'not_synced' },
  createdAt: '2030-08-01T00:00:00.000Z',
  updatedAt: '2030-08-02T00:00:00.000Z'
}

beforeEach(() => {
  dependencies.mode.useMockApi = false
  vi.clearAllMocks()
})

describe('task API mutations', () => {
  it('PATCHes the task URL with the exact update body, including null fields', async () => {
    const input: UpdateTaskInput = {
      title: '更新後の課題',
      subject: null,
      description: null
    }
    dependencies.httpClient.patch.mockResolvedValue({ data: task })

    await expect(updateTask(task.id, input)).resolves.toEqual(task)
    expect(dependencies.httpClient.patch).toHaveBeenCalledWith(`/tasks/${task.id}`, input)
  })

  it('PATCHes the dedicated status URL with a status body', async () => {
    const completed = { ...task, status: 'completed' as const }
    dependencies.httpClient.patch.mockResolvedValue({ data: completed })

    await expect(updateTaskStatus(task.id, 'completed')).resolves.toEqual(completed)
    expect(dependencies.httpClient.patch).toHaveBeenCalledWith(`/tasks/${task.id}/status`, {
      status: 'completed'
    })
  })

  it('DELETEs the task URL', async () => {
    dependencies.httpClient.delete.mockResolvedValue({})

    await expect(deleteTask(task.id)).resolves.toBeUndefined()
    expect(dependencies.httpClient.delete).toHaveBeenCalledWith(`/tasks/${task.id}`)
  })

  it('exposes HTTP failures as mutation-compatible ApiError values', async () => {
    dependencies.httpClient.patch.mockRejectedValue(new Error('request failed'))

    await expect(updateTask(task.id, { title: '失敗' })).rejects.toEqual(
      expect.objectContaining({ code: 'UNKNOWN_ERROR' })
    )
  })

  it('uses mock handlers instead of Axios when mock mode is enabled', async () => {
    dependencies.mode.useMockApi = true
    dependencies.mockHandlers.mockUpdateTask.mockResolvedValue(task)
    dependencies.mockHandlers.mockUpdateTaskStatus.mockResolvedValue({
      ...task,
      status: 'completed'
    })
    dependencies.mockHandlers.mockDeleteTask.mockResolvedValue(undefined)

    await updateTask(task.id, { subject: null })
    await updateTaskStatus(task.id, 'completed')
    await deleteTask(task.id)

    expect(dependencies.mockHandlers.mockUpdateTask).toHaveBeenCalledWith(task.id, {
      subject: null
    })
    expect(dependencies.mockHandlers.mockUpdateTaskStatus).toHaveBeenCalledWith(
      task.id,
      'completed'
    )
    expect(dependencies.mockHandlers.mockDeleteTask).toHaveBeenCalledWith(task.id)
    expect(dependencies.httpClient.patch).not.toHaveBeenCalled()
    expect(dependencies.httpClient.delete).not.toHaveBeenCalled()
  })
})
