import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Task } from '@shared/types/api'
import { matchesMockTaskFilter } from './taskHandlers'

function task(title: string, deadline: string, status: Task['status'] = 'incomplete'): Task {
  return {
    id: title,
    title,
    subject: null,
    deadline,
    submissionMethod: null,
    description: null,
    status,
    sourceImageUrl: null,
    sourceImageName: null,
    analysisId: null,
    confidence: null,
    calendarSync: null,
    createdAt: '2026-08-01T00:00:00.000Z',
    updatedAt: '2026-08-01T00:00:00.000Z'
  }
}

afterEach(() => vi.useRealTimers())

describe('mock task filters', () => {
  it('keeps today incomplete-only while allowing a past-due today task to overlap overdue', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-08-07T20:00:00+09:00'))
    const tasks = [
      task('A', '2026-08-07T23:59:00+09:00'),
      task('B', '2026-08-07T17:00:00+09:00'),
      task('C', '2026-08-07T23:59:00+09:00', 'completed'),
      task('D', '2026-08-08T23:59:00+09:00'),
      task('E', '2026-08-06T23:59:00+09:00')
    ]
    const titles = (filter: NonNullable<Parameters<typeof matchesMockTaskFilter>[1]>) =>
      tasks.filter((item) => matchesMockTaskFilter(item, filter)).map((item) => item.title)

    expect(titles('today')).toEqual(['A', 'B'])
    expect(titles('overdue')).toEqual(['B', 'E'])
    expect(titles('completed')).toEqual(['C'])
    expect(titles('incomplete')).toEqual(['A', 'B', 'D', 'E'])
  })
})
