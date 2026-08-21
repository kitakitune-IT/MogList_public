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
  it('renders the upcoming filter as 未完了 and trusts the backend to exclude completed/overdue', () => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [baseTask], total: 1, page: 1, pageSize: 50 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage('upcoming')

    expect(screen.getByRole('heading', { name: '未完了のタスク' })).toBeInTheDocument()
    expect(screen.getByText('期限内の未完了')).toBeInTheDocument()
    // 200件まとめ取り + クライアント側の絞り込みは廃止(200件超で取りこぼしていたため)
    expect(hooks.useTasks).toHaveBeenCalledWith({
      filter: 'upcoming', sort: 'deadlineAsc'
    } satisfies TaskListQuery)
  })

  it('defaults to the upcoming filter when no filter is given', () => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [baseTask], total: 1, page: 1, pageSize: 50 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    render(
      <MemoryRouter initialEntries={['/tasks']}>
        <TaskListPage />
      </MemoryRouter>
    )

    expect(screen.getByRole('heading', { name: '未完了のタスク' })).toBeInTheDocument()
    expect(hooks.useTasks).toHaveBeenCalledWith({
      filter: 'upcoming', sort: 'deadlineAsc'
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
    expect(hooks.useTasks).toHaveBeenCalledWith({ filter, sort: 'deadlineAsc' })
  })

  it('uses the 未完了 wording for the empty upcoming state', () => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [], total: 0, page: 1, pageSize: 50 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage('upcoming')

    expect(screen.getByText('未完了のタスクはありません')).toBeInTheDocument()
  })

  it('reserves room for the floating add button so card actions stay clickable', () => {
    hooks.useTasks.mockReturnValue({
      data: { tasks: [baseTask], total: 1, page: 1, pageSize: 50 } satisfies TaskListResponse,
      isLoading: false,
      isError: false,
      error: null,
      refetch: vi.fn()
    })

    renderPage('upcoming')

    // 右下固定の「+」ボタンは、カード右上の削除/編集ボタンと同じ列に重なるため、
    // その位置に来たカードのボタンがクリックを奪われていた
    const addButton = screen.getByRole('link', { name: 'タスクを追加' })
    expect(addButton).toHaveClass('fixed')
    const page = addButton.parentElement as HTMLElement
    expect(page.className).toContain('pb-24')
    expect(page.className).toContain('pr-16')
  })
})
