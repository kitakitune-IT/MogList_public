import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task, TaskListQuery, TaskListResponse } from '@shared/types/api'

const hooks = vi.hoisted(() => ({ useTasks: vi.fn(), toggle: vi.fn() }))

vi.mock('@renderer/hooks/useTasks', () => ({ useTasks: hooks.useTasks }))
vi.mock('@renderer/stores/sidebarStore', () => ({
  useSidebarStore: () => ({ isOpen: true, toggle: hooks.toggle })
}))

import { Sidebar } from './Sidebar'

const baseTask: Task = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '未完了',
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
  hooks.useTasks.mockReset().mockImplementation((query: TaskListQuery) => {
    if (query.filter === 'all') {
      const tasks = [
        baseTask,
        { ...baseTask, id: '22222222-2222-4222-8222-222222222222', deadline: '2000-01-01T00:00:00.000Z' },
        { ...baseTask, id: '33333333-3333-4333-8333-333333333333', status: 'completed' as const }
      ]
      return { data: { tasks, total: 3, page: 1, pageSize: 200 } satisfies TaskListResponse }
    }
    const totals = { today: 2, completed: 3, overdue: 4 }
    return {
      data: {
        tasks: [],
        total: totals[query.filter as keyof typeof totals] ?? 0,
        page: 1,
        pageSize: 1
      } satisfies TaskListResponse
    }
  })
})

describe('Sidebar task labels and counts', () => {
  it('labels the existing all route as 未完了 and keeps its existing count calculation', () => {
    render(
      <MemoryRouter initialEntries={['/tasks?filter=all']}>
        <Sidebar />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: '未完了 1' })).toBeInTheDocument()
    expect(screen.queryByText('すべて')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '今日 2' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '完了 3' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '期限切れ 4' })).toBeInTheDocument()
    expect(hooks.useTasks).toHaveBeenCalledWith({ filter: 'all', pageSize: 200 })
    expect(hooks.useTasks).toHaveBeenCalledWith({ filter: 'today', pageSize: 1 })
  })
})
