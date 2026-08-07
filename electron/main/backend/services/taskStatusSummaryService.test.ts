// @vitest-environment node

import { describe, expect, it } from 'vitest'
import {
  TaskStatusSummaryService,
  URGENT_WINDOW_MS,
  calculateTaskStatusSummary,
  type TaskStatusSummarySource
} from './taskStatusSummaryService'

const NOW = new Date('2026-08-07T17:00:00+09:00')

function task(
  deadline: string | null = new Date(NOW.getTime() + 48 * 60 * 60 * 1000).toISOString(),
  status: TaskStatusSummarySource['status'] = 'incomplete'
): TaskStatusSummarySource {
  return { status, deadline }
}

describe('task status summary calculation', () => {
  it.each([
    [0, 'empty'],
    [1, 'few'],
    [2, 'few'],
    [3, 'few'],
    [4, 'many'],
    [10, 'many']
  ] as const)('maps %i incomplete tasks to %s', (count, status) => {
    const summary = calculateTaskStatusSummary(Array.from({ length: count }, () => task()), NOW)
    expect(summary).toEqual({ status, counts: { incomplete: count, dueWithin24Hours: 0 } })
  })

  it.each([
    [0, true],
    [23 * 60 * 60 * 1000 + 59 * 60 * 1000 + 59 * 1000, true],
    [URGENT_WINDOW_MS, true],
    [URGENT_WINDOW_MS + 1000, false],
    [-1000, false]
  ] as const)('handles deadline offset %i ms at the inclusive 24-hour boundary', (offset, urgent) => {
    const deadline = new Date(NOW.getTime() + offset).toISOString()
    expect(calculateTaskStatusSummary([task(deadline)], NOW)).toEqual({
      status: urgent ? 'urgent' : 'few',
      counts: { incomplete: 1, dueWithin24Hours: urgent ? 1 : 0 }
    })
  })

  it('gives urgent priority over both few and many', () => {
    const urgent = task(new Date(NOW.getTime() + 60 * 60 * 1000).toISOString())
    expect(calculateTaskStatusSummary([urgent], NOW).status).toBe('urgent')
    expect(calculateTaskStatusSummary([urgent, task(), task(), task()], NOW)).toEqual({
      status: 'urgent',
      counts: { incomplete: 4, dueWithin24Hours: 1 }
    })
    expect(calculateTaskStatusSummary([urgent, urgent], NOW)).toEqual({
      status: 'urgent',
      counts: { incomplete: 2, dueWithin24Hours: 2 }
    })
  })

  it('excludes completed tasks, null deadlines, invalid deadlines, and overdue deadlines from urgent', () => {
    const completedSoon = task(new Date(NOW.getTime() + 60 * 60 * 1000).toISOString(), 'completed')
    const completedTasks = Array.from({ length: 100 }, () => completedSoon)
    expect(calculateTaskStatusSummary(completedTasks, NOW)).toEqual({
      status: 'empty', counts: { incomplete: 0, dueWithin24Hours: 0 }
    })
    expect(calculateTaskStatusSummary([
      task(null),
      task('not-a-date'),
      task(new Date(NOW.getTime() - 1000).toISOString())
    ], NOW)).toEqual({
      status: 'few', counts: { incomplete: 3, dueWithin24Hours: 0 }
    })
  })

  it('reads repository state on every service call instead of caching a summary', async () => {
    let tasks: TaskStatusSummarySource[] = []
    let calls = 0
    const repository = {
      async list(): Promise<TaskStatusSummarySource[]> {
        calls += 1
        return structuredClone(tasks)
      }
    }
    const service = new TaskStatusSummaryService(repository, () => NOW)
    await expect(service.get()).resolves.toMatchObject({ status: 'empty' })
    tasks = [task()]
    await expect(service.get()).resolves.toMatchObject({ status: 'few' })
    expect(calls).toBe(2)
  })
})
