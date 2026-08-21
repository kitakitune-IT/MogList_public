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
    const totals = { today: 2, completed: 3, overdue: 4, upcoming: 1 }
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
  it('labels the upcoming route as 未完了 and reads every count from the backend total', () => {
    render(
      <MemoryRouter initialEntries={['/tasks?filter=upcoming']}>
        <Sidebar />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: '未完了 1' })).toBeInTheDocument()
    expect(screen.queryByText('すべて')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '今日 2' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '完了 3' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '期限切れ 4' })).toBeInTheDocument()
  })

  it('counts 未完了 with the backend upcoming filter instead of fetching 200 tasks', () => {
    render(
      <MemoryRouter initialEntries={['/tasks?filter=upcoming']}>
        <Sidebar />
      </MemoryRouter>
    )

    // 期限切れを二重に数えないよう、専用の`upcoming`フィルタを1件だけ取得して`total`を読む
    expect(hooks.useTasks).toHaveBeenCalledWith({ filter: 'upcoming', pageSize: 1 })
    expect(hooks.useTasks).toHaveBeenCalledWith({ filter: 'today', pageSize: 1 })
    // 200件まとめ取りしてクライアント側で数える古い方法は使わない(200件超で件数がずれるため)
    expect(hooks.useTasks).not.toHaveBeenCalledWith({ filter: 'all', pageSize: 200 })
  })

  it('highlights 未完了 when /tasks is opened without an explicit filter', () => {
    render(
      <MemoryRouter initialEntries={['/tasks']}>
        <Sidebar />
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: '未完了 1' })).toHaveClass('bg-[#6B4023]')
  })
})
