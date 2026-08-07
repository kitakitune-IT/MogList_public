import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task, TaskListQuery, TaskListResponse } from '@shared/types/api'

const hooks = vi.hoisted(() => ({ useTasks: vi.fn() }))

vi.mock('@renderer/hooks/useTasks', () => ({ useTasks: hooks.useTasks }))
vi.mock('@renderer/components/task/TaskList', () => ({
  TaskList: ({ tasks }: { tasks: Task[] }) => (
    <ul>{tasks.map((task) => <li key={task.id}>{task.title}</li>)}</ul>
  )
}))

import { TaskListPage } from './TaskListPage'

const baseTask: Task = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '期限内の未完了',
  subject: null,
  deadline: '2099-08-08T23:59:00+09:00',
  submissionMethod: null,
  description: null,
  status: 'incomplete',
  sourceImageUrl: null,
  sourceImageName: null,
  analysisId: null,
  confidence: null,
  calendarSync: null,
  createdAt: '2030-08-01T00:00:00.000Z',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

beforeEach(() => {
  hooks.useTasks.mockReset()
})

function renderPage(filter: string): void {
  render(
    <MemoryRouter initialEntries={[`/tasks?filter=${filter}`]}>
      <TaskListPage />
    </MemoryRouter>
  )
}

describe('TaskListPage filters', () => {
  it('shows the existing all filter as 未完了 while excluding completed and overdue tasks', () => {
    const tasks = [
      baseTask,
      { ...baseTask, id: '22222222-2222-4222-8222-222222222222', title: '期限切れ', deadline: '2000-01-01T00:00:00.000Z' },
      { ...baseTask, id: '33333333-3333-4333-8333-333333333333', title: '完了済み', status: 'completed' as const }
    ]
    hooks.useTasks.mockReturnValue({
      data: { tasks, total: 3, page: 1, pageSize: 200 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage('all')

    expect(screen.getByRole('heading', { name: '未完了のタスク' })).toBeInTheDocument()
    expect(screen.getByText('期限内の未完了')).toBeInTheDocument()
    expect(screen.queryByText('期限切れ')).not.toBeInTheDocument()
    expect(screen.queryByText('完了済み')).not.toBeInTheDocument()
    expect(screen.queryByText(/すべて/)).not.toBeInTheDocument()
    expect(hooks.useTasks).toHaveBeenCalledWith({
      filter: 'all', sort: 'deadlineAsc', pageSize: 200
    } satisfies TaskListQuery)
  })

  it.each([
    ['today', '今日のタスク'],
    ['completed', '完了したタスク'],
    ['overdue', '期限切れのタスク']
  ])('keeps the %s filter and heading unchanged', (filter, heading) => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [baseTask], total: 1, page: 1, pageSize: 50 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage(filter)

    expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    expect(hooks.useTasks).toHaveBeenCalledWith({
      filter, sort: 'deadlineAsc', pageSize: undefined
    })
  })

  it('uses the 未完了 wording for the empty all-filter state', () => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [], total: 0, page: 1, pageSize: 200 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage('all')

    expect(screen.getByText('未完了のタスクはありません')).toBeInTheDocument()
    expect(screen.queryByText('タスクはありません')).not.toBeInTheDocument()
  })
})
