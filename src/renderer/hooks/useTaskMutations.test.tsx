import { createElement, type ReactNode } from 'react'
import { act, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task, TaskListResponse } from '@shared/types/api'
import { queryKeys } from './queryKeys'

const api = vi.hoisted(() => ({
  createTask: vi.fn(),
  deleteTask: vi.fn(),
  updateTask: vi.fn(),
  updateTaskStatus: vi.fn()
}))

vi.mock('@renderer/services/api/taskApi', () => api)

import { useCreateTask, useDeleteTask, useUpdateTask, useUpdateTaskStatus } from './useTaskMutations'

const task: Task = {
  id: 'e767515c-e805-4654-a844-c2c9e94ee8d8',
  title: '課題',
  subject: '情報',
  deadline: '2030-08-08T23:59:00+09:00',
  submissionMethod: 'LMS',
  description: '説明',
  status: 'incomplete',
  sourceImageUrl: null,
  sourceImageName: null,
  analysisId: null,
  confidence: null,
  calendarSync: { status: 'not_synced' },
  createdAt: '2030-08-01T00:00:00.000Z',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

beforeEach(() => {
  vi.clearAllMocks()
})

function createHarness(): {
  queryClient: QueryClient
  wrapper: ({ children }: { children: ReactNode }) => JSX.Element
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  })
  const wrapper = ({ children }: { children: ReactNode }): JSX.Element =>
    createElement(QueryClientProvider, { client: queryClient }, children)
  return { queryClient, wrapper }
}

function seedList(queryClient: QueryClient): void {
  const response: TaskListResponse = { tasks: [task], total: 1, page: 1, pageSize: 50 }
  queryClient.setQueryData(queryKeys.tasks({}), response)
}

describe('task mutation cache handling', () => {
  it('invalidates task lists after creating a task', async () => {
    api.createTask.mockResolvedValue(task)
    const { queryClient, wrapper } = createHarness()
    seedList(queryClient)
    const { result } = renderHook(() => useCreateTask(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ title: task.title, deadline: task.deadline })
    })

    expect(api.createTask).toHaveBeenCalledWith({ title: task.title, deadline: task.deadline })
    expect(queryClient.getQueryState(queryKeys.tasks({}))?.isInvalidated).toBe(true)
  })

  it('updates detail immediately and invalidates lists after editing', async () => {
    const updated = { ...task, title: '更新済み', subject: null }
    api.updateTask.mockResolvedValue(updated)
    const { queryClient, wrapper } = createHarness()
    queryClient.setQueryData(queryKeys.task(task.id), task)
    seedList(queryClient)
    const { result } = renderHook(() => useUpdateTask(task.id), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ title: updated.title, subject: null })
    })

    expect(api.updateTask).toHaveBeenCalledWith(task.id, {
      title: updated.title,
      subject: null
    })
    expect(queryClient.getQueryData(queryKeys.task(task.id))).toEqual(updated)
    expect(queryClient.getQueryState(queryKeys.tasks({}))?.isInvalidated).toBe(true)
  })

  it('updates detail immediately and invalidates lists after a status change', async () => {
    const completed = { ...task, status: 'completed' as const }
    api.updateTaskStatus.mockResolvedValue(completed)
    const { queryClient, wrapper } = createHarness()
    queryClient.setQueryData(queryKeys.task(task.id), task)
    seedList(queryClient)
    const { result } = renderHook(() => useUpdateTaskStatus(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync({ taskId: task.id, status: 'completed' })
    })

    expect(api.updateTaskStatus).toHaveBeenCalledWith(task.id, 'completed')
    expect(queryClient.getQueryData(queryKeys.task(task.id))).toEqual(completed)
    expect(queryClient.getQueryState(queryKeys.tasks({}))?.isInvalidated).toBe(true)
  })

  it('removes detail and invalidates lists after deletion', async () => {
    api.deleteTask.mockResolvedValue(undefined)
    const { queryClient, wrapper } = createHarness()
    queryClient.setQueryData(queryKeys.task(task.id), task)
    seedList(queryClient)
    const { result } = renderHook(() => useDeleteTask(), { wrapper })

    await act(async () => {
      await result.current.mutateAsync(task.id)
    })

    expect(api.deleteTask).toHaveBeenCalledWith(task.id)
    expect(queryClient.getQueryState(queryKeys.task(task.id))).toBeUndefined()
    expect(queryClient.getQueryState(queryKeys.tasks({}))?.isInvalidated).toBe(true)
  })

  it('enters the error state when the API mutation fails', async () => {
    const error = new Error('request failed')
    api.updateTask.mockRejectedValue(error)
    const { wrapper } = createHarness()
    const { result } = renderHook(() => useUpdateTask(task.id), { wrapper })

    await act(async () => {
      await expect(result.current.mutateAsync({ title: '失敗' })).rejects.toBe(error)
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(result.current.error).toBe(error)
  })
})
