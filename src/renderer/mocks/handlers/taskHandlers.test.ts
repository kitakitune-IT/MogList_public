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
  it('keeps today to still-pending tasks so a past-due today task lands in overdue only', () => {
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

    // Bは今日締切だが20:00時点で既に過ぎているため、「今日」ではなく「期限切れ」だけに出る
    expect(titles('today')).toEqual(['A'])
    expect(titles('overdue')).toEqual(['B', 'E'])
    expect(titles('completed')).toEqual(['C'])
    expect(titles('incomplete')).toEqual(['A', 'B', 'D', 'E'])
    expect(titles('upcoming')).toEqual(['A', 'D'])
  })

  it('keeps thisWeek disjoint from overdue, matching the backend', () => {
    vi.useFakeTimers()
    // 2026-08-22は土曜。月曜始まりの週は 08/17〜08/23
    vi.setSystemTime(new Date('2026-08-22T01:15:00+09:00'))
    const tasks = [
      task('今週だが期限切れ', '2026-08-21T16:59:00+09:00'),
      task('今週でまだ間に合う', '2026-08-23T23:59:00+09:00'),
      task('来週', '2026-08-24T23:59:00+09:00')
    ]
    const titles = (filter: NonNullable<Parameters<typeof matchesMockTaskFilter>[1]>) =>
      tasks.filter((item) => matchesMockTaskFilter(item, filter)).map((item) => item.title)

    expect(titles('thisWeek')).toEqual(['今週でまだ間に合う'])
    expect(titles('overdue')).toEqual(['今週だが期限切れ'])
  })
})
