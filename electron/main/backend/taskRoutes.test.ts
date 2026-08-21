// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FastifyInstance } from 'fastify'
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ApiErrorResponse, ApiHealth, Task, TaskListResponse } from '@shared/types/api'
import { createRuntimeApiConfig } from '@shared/constants'
import { taskStatusSummarySchema, type TaskStatusSummary } from './schemas/taskSchema'
import { getDroppedFileExtension } from '../droppedFileExtension'
import { createBackendServer } from './server'

const servers: FastifyInstance[] = []
const temporaryDirectories: string[] = []

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(servers.splice(0).map((server) => server.close()))
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createUserDataPath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-task-test-'))
  temporaryDirectories.push(directory)
  return directory
}

async function createTestServer(userDataPath?: string, now?: () => Date): Promise<FastifyInstance> {
  const resolvedUserDataPath = userDataPath ?? (await createUserDataPath())
  const server = await createBackendServer({
    version: 'test-version',
    userDataPath: resolvedUserDataPath,
    apiBaseUrl: createRuntimeApiConfig(3000).baseUrl,
    logger: false,
    now
  })
  servers.push(server)
  return server
}

async function createTask(
  server: FastifyInstance,
  overrides: Record<string, unknown> = {}
): Promise<Task> {
  const response = await server.inject({
    method: 'POST',
    url: '/api/v1/tasks',
    payload: {
      title: 'レポート課題',
      subject: '情報',
      deadline: '2030-04-10T23:59:00+09:00',
      submissionMethod: 'LMS',
      description: '第1章を提出する',
      ...overrides
    }
  })
  expect(response.statusCode).toBe(201)
  return response.json<Task>()
}

describe('task CRUD API', () => {
  it('returns an empty status summary with no individual task fields', async () => {
    const server = await createTestServer(undefined, () => new Date('2026-08-07T17:00:00+09:00'))
    const response = await server.inject({ method: 'GET', url: '/api/v1/tasks/status-summary' })
    const body = response.json<TaskStatusSummary>()
    expect(response.statusCode).toBe(200)
    expect(taskStatusSummarySchema.parse(body)).toEqual({
      status: 'empty', counts: { incomplete: 0, dueWithin24Hours: 0 }
    })
    expect(Object.keys(body).sort()).toEqual(['counts', 'status'])
    expect(Object.keys(body.counts).sort()).toEqual(['dueWithin24Hours', 'incomplete'])
  })

  it('reflects create, update, complete, and delete mutations immediately', async () => {
    const fixedNow = new Date('2026-08-07T17:00:00+09:00')
    const server = await createTestServer(undefined, () => fixedNow)
    const summary = async (): Promise<TaskStatusSummary> => {
      const response = await server.inject({ method: 'GET', url: '/api/v1/tasks/status-summary' })
      expect(response.statusCode).toBe(200)
      return response.json<TaskStatusSummary>()
    }

    expect((await summary()).status).toBe('empty')
    const tasks: Task[] = []
    for (let index = 0; index < 3; index += 1) {
      tasks.push(await createTask(server, {
        title: `課題${index + 1}`,
        deadline: '2026-08-10T17:00:00+09:00'
      }))
    }
    expect(await summary()).toEqual({ status: 'few', counts: { incomplete: 3, dueWithin24Hours: 0 } })

    const fourth = await createTask(server, {
      title: '課題4', deadline: '2026-08-10T17:00:00+09:00'
    })
    expect((await summary()).status).toBe('many')

    await server.inject({
      method: 'PATCH', url: `/api/v1/tasks/${fourth.id}/status`, payload: { status: 'completed' }
    })
    expect((await summary()).status).toBe('few')

    await server.inject({
      method: 'PATCH', url: `/api/v1/tasks/${tasks[0].id}`,
      payload: { deadline: '2026-08-08T16:00:00+09:00' }
    })
    expect(await summary()).toEqual({ status: 'urgent', counts: { incomplete: 3, dueWithin24Hours: 1 } })

    await server.inject({
      method: 'PATCH', url: `/api/v1/tasks/${tasks[0].id}/status`, payload: { status: 'completed' }
    })
    expect(await summary()).toEqual({ status: 'few', counts: { incomplete: 2, dueWithin24Hours: 0 } })

    for (const remaining of tasks.slice(1)) {
      await server.inject({ method: 'DELETE', url: `/api/v1/tasks/${remaining.id}` })
    }
    expect(await summary()).toEqual({ status: 'empty', counts: { incomplete: 0, dueWithin24Hours: 0 } })
  })

  it('creates, lists, and retrieves a task with the existing response contract', async () => {
    const server = await createTestServer()
    const task = await createTask(server)

    expect(task.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(task.status).toBe('incomplete')
    expect(task.calendarSync).toEqual({ status: 'not_synced' })
    expect(task.confidence).toBeNull()
    expect(task.sourceImageName).toBeNull()
    expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false)

    const listResponse = await server.inject({ method: 'GET', url: '/api/v1/tasks' })
    expect(listResponse.statusCode).toBe(200)
    expect(listResponse.json<TaskListResponse>()).toMatchObject({
      tasks: [{ id: task.id }],
      total: 1,
      page: 1,
      pageSize: 50
    })

    const detailResponse = await server.inject({
      method: 'GET',
      url: `/api/v1/tasks/${task.id}`
    })
    expect(detailResponse.statusCode).toBe(200)
    expect(detailResponse.json<Task>()).toEqual(task)
  })

  it('filters today to still-pending tasks and moves a past-due today task to overdue only', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-07T20:00:00+09:00'))
    const server = await createTestServer()
    const created: Task[] = []
    for (const input of [
      { title: 'A', deadline: '2026-08-07T23:59:00+09:00' },
      { title: 'B', deadline: '2026-08-07T17:00:00+09:00' },
      { title: 'C', deadline: '2026-08-07T23:59:00+09:00' },
      { title: 'D', deadline: '2026-08-08T23:59:00+09:00' },
      { title: 'E', deadline: '2026-08-06T23:59:00+09:00' }
    ]) {
      created.push(await createTask(server, input))
    }
    await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${created[2].id}/status`,
      payload: { status: 'completed' }
    })

    const list = async (filter: string): Promise<TaskListResponse> => {
      const response = await server.inject({ method: 'GET', url: `/api/v1/tasks?filter=${filter}` })
      expect(response.statusCode).toBe(200)
      return response.json<TaskListResponse>()
    }

    // Bは今日締切だが20:00時点で既に17:00を過ぎている。期限切れ専用タブだけで数え、
    // 「今日」には出さない(同じタスクを複数タブで二重に数えないため)
    const today = await list('today')
    expect(today.total).toBe(1)
    expect(today.tasks.map((task) => task.title)).toEqual(['A'])
    expect((await list('overdue')).tasks.map((task) => task.title)).toEqual(['E', 'B'])
    expect((await list('completed')).tasks.map((task) => task.title)).toEqual(['C'])
    expect((await list('incomplete')).tasks.map((task) => task.title)).toEqual(['E', 'B', 'A', 'D'])
  })

  it('keeps every remaining-work filter disjoint from overdue', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 2026-08-22は土曜。月曜始まりの週は 08/17〜08/23
    vi.setSystemTime(new Date('2026-08-22T01:15:00+09:00'))
    const server = await createTestServer()
    for (const input of [
      { title: '今週だが期限切れ', deadline: '2026-08-21T16:59:00+09:00' },
      { title: '今週でまだ間に合う', deadline: '2026-08-23T23:59:00+09:00' },
      { title: '来週', deadline: '2026-08-24T23:59:00+09:00' }
    ]) {
      await createTask(server, input)
    }

    const list = async (filter: string): Promise<TaskListResponse> => {
      const response = await server.inject({ method: 'GET', url: `/api/v1/tasks?filter=${filter}` })
      expect(response.statusCode).toBe(200)
      return response.json<TaskListResponse>()
    }

    // 期限切れの1件が「今週締切」にも数えられて2件になっていたのが元の不具合
    const thisWeek = await list('thisWeek')
    expect(thisWeek.tasks.map((task) => task.title)).toEqual(['今週でまだ間に合う'])
    expect(thisWeek.total).toBe(1)

    const overdueIds = new Set((await list('overdue')).tasks.map((task) => task.id))
    expect(overdueIds.size).toBe(1)
    for (const filter of ['upcoming', 'dueSoon', 'today', 'thisWeek']) {
      const body = await list(filter)
      expect(body.tasks.some((task) => overdueIds.has(task.id))).toBe(false)
    }
  })

  it('keeps dueSoon exclusive with overdue and matches the status-summary threshold', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-07T20:00:00+09:00'))
    const server = await createTestServer()
    for (const input of [
      { title: '期限切れ', deadline: '2026-08-06T23:59:00+09:00' },
      { title: '1分前に締切', deadline: '2026-08-07T19:59:00+09:00' },
      { title: '24時間以内', deadline: '2026-08-08T10:00:00+09:00' },
      { title: 'ちょうど24時間後', deadline: '2026-08-08T20:00:00+09:00' },
      { title: '24時間より先', deadline: '2026-08-08T20:00:01+09:00' }
    ]) {
      await createTask(server, input)
    }

    const list = async (filter: string): Promise<TaskListResponse> => {
      const response = await server.inject({ method: 'GET', url: `/api/v1/tasks?filter=${filter}` })
      expect(response.statusCode).toBe(200)
      return response.json<TaskListResponse>()
    }

    // 締切を過ぎたものは`dueSoon`に入らない(以前は下限が無く期限切れも含んでしまっていた)
    const dueSoon = await list('dueSoon')
    expect(dueSoon.tasks.map((task) => task.title)).toEqual(['24時間以内', 'ちょうど24時間後'])
    const overdue = await list('overdue')
    expect(overdue.tasks.map((task) => task.title)).toEqual(['期限切れ', '1分前に締切'])
    // 両者は排他
    const dueSoonIds = new Set(dueSoon.tasks.map((task) => task.id))
    expect(overdue.tasks.some((task) => dueSoonIds.has(task.id))).toBe(false)

    // status-summaryの`dueWithin24Hours`と件数が一致する(定義が2箇所でずれていた)
    const summary = await server.inject({ method: 'GET', url: '/api/v1/tasks/status-summary' })
    expect(summary.json().counts.dueWithin24Hours).toBe(dueSoon.total)
  })

  it('excludes overdue tasks from the upcoming filter used by the 未完了 tab', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-07T20:00:00+09:00'))
    const server = await createTestServer()
    for (const input of [
      { title: '期限切れ', deadline: '2026-08-06T23:59:00+09:00' },
      { title: '期限内', deadline: '2026-08-09T23:59:00+09:00' }
    ]) {
      await createTask(server, input)
    }
    const completed = await createTask(server, { title: '完了済み', deadline: '2026-08-09T23:59:00+09:00' })
    await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${completed.id}/status`,
      payload: { status: 'completed' }
    })

    const response = await server.inject({ method: 'GET', url: '/api/v1/tasks?filter=upcoming' })
    expect(response.statusCode).toBe(200)
    const body = response.json<TaskListResponse>()
    expect(body.tasks.map((task) => task.title)).toEqual(['期限内'])
    expect(body.total).toBe(1)
  })

  it('excludes completed tasks from thisWeek, even when their deadline falls inside the week', async () => {
    // 2026-08-07 is a Friday; the local week (Mon-start) runs 2026-08-03..2026-08-10
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-08-07T20:00:00+09:00'))
    const server = await createTestServer()
    const insideWeek = await createTask(server, { title: '今週の課題', deadline: '2026-08-09T23:59:00+09:00' })
    const alsoInsideWeek = await createTask(server, {
      title: '今週の完了済み課題',
      deadline: '2026-08-08T23:59:00+09:00'
    })
    await createTask(server, { title: '来週の課題', deadline: '2026-08-12T23:59:00+09:00' })
    await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${alsoInsideWeek.id}/status`,
      payload: { status: 'completed' }
    })

    const response = await server.inject({ method: 'GET', url: '/api/v1/tasks?filter=thisWeek' })
    expect(response.statusCode).toBe(200)
    const body = response.json<TaskListResponse>()
    expect(body.tasks.map((task) => task.id)).toEqual([insideWeek.id])
    expect(body.total).toBe(1)
  })

  it.each([
    ['image/png', 'png'],
    ['image/jpeg', 'jpg'],
    ['image/webp', 'webp'],
    ['application/pdf', 'pdf']
  ])('maps dropped %s data to a .%s temporary file', (mimeType, extension) => {
    expect(getDroppedFileExtension(mimeType)).toBe(extension)
  })

  it('updates fields, clears nullable fields, and preserves createdAt', async () => {
    const server = await createTestServer()
    const task = await createTask(server)

    const response = await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${task.id}`,
      payload: {
        title: '更新済みレポート',
        subject: null,
        submissionMethod: null,
        description: null
      }
    })
    const updated = response.json<Task>()

    expect(response.statusCode).toBe(200)
    expect(updated).toMatchObject({
      title: '更新済みレポート',
      subject: null,
      submissionMethod: null,
      description: null,
      createdAt: task.createdAt
    })
    expect(Date.parse(updated.updatedAt)).toBeGreaterThanOrEqual(Date.parse(task.updatedAt))
  })

  it('changes status and deletes a task', async () => {
    const server = await createTestServer()
    const task = await createTask(server)

    const statusResponse = await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${task.id}/status`,
      payload: { status: 'completed' }
    })
    expect(statusResponse.statusCode).toBe(200)
    expect(statusResponse.json<Task>().status).toBe('completed')

    const deleteResponse = await server.inject({
      method: 'DELETE',
      url: `/api/v1/tasks/${task.id}`
    })
    expect(deleteResponse.statusCode).toBe(204)
    expect(deleteResponse.body).toBe('')

    const detailResponse = await server.inject({
      method: 'GET',
      url: `/api/v1/tasks/${task.id}`
    })
    expect(detailResponse.statusCode).toBe(404)
    expect(detailResponse.json<ApiErrorResponse>().error.code).toBe('NOT_FOUND')
  })

  it('returns NOT_FOUND for valid missing IDs', async () => {
    const server = await createTestServer()
    const response = await server.inject({
      method: 'GET',
      url: '/api/v1/tasks/00000000-0000-4000-8000-000000000000'
    })

    expect(response.statusCode).toBe(404)
    expect(response.json<ApiErrorResponse>().error.code).toBe('NOT_FOUND')
  })

  it('returns VALIDATION_ERROR for invalid bodies, IDs, statuses, dates, and queries', async () => {
    const server = await createTestServer()
    const requests = [
      server.inject({ method: 'POST', url: '/api/v1/tasks', payload: {} }),
      server.inject({
        method: 'POST',
        url: '/api/v1/tasks',
        payload: { title: '課題', deadline: 'not-a-date' }
      }),
      server.inject({ method: 'GET', url: '/api/v1/tasks/not-a-uuid' }),
      server.inject({ method: 'GET', url: '/api/v1/tasks?page=0&pageSize=nope' }),
      server.inject({
        method: 'PATCH',
        url: '/api/v1/tasks/00000000-0000-4000-8000-000000000000/status',
        payload: { status: 'unknown' }
      }),
      server.inject({
        method: 'PATCH',
        url: '/api/v1/tasks/00000000-0000-4000-8000-000000000000',
        payload: { title: null }
      }),
      server.inject({
        method: 'PATCH',
        url: '/api/v1/tasks/00000000-0000-4000-8000-000000000000',
        payload: { title: '   ', deadline: null }
      }),
      server.inject({
        method: 'POST',
        url: '/api/v1/tasks',
        headers: { 'content-type': 'application/json' },
        payload: '{ invalid json'
      })
    ]

    for (const response of await Promise.all(requests)) {
      expect(response.statusCode).toBe(422)
      expect(response.json<ApiErrorResponse>().error.code).toBe('VALIDATION_ERROR')
    }
  })

  it('searches, filters, sorts, and paginates consistently with the renderer mock', async () => {
    const server = await createTestServer()
    const later = await createTask(server, {
      title: '数学レポート',
      subject: '数学',
      deadline: '2035-05-02T10:00:00+09:00'
    })
    const earlier = await createTask(server, {
      title: '英語エッセイ',
      subject: '英語',
      description: '数学との比較',
      deadline: '2035-05-01T10:00:00+09:00'
    })
    await server.inject({
      method: 'PATCH',
      url: `/api/v1/tasks/${later.id}/status`,
      payload: { status: 'completed' }
    })

    const filtered = await server.inject({
      method: 'GET',
      url: '/api/v1/tasks?search=%E6%95%B0%E5%AD%A6&filter=incomplete&sort=deadlineAsc&page=1&pageSize=1'
    })
    expect(filtered.statusCode).toBe(200)
    expect(filtered.json<TaskListResponse>()).toMatchObject({
      tasks: [{ id: earlier.id }],
      total: 1,
      page: 1,
      pageSize: 1
    })

    const completed = await server.inject({
      method: 'GET',
      url: '/api/v1/tasks?filter=completed'
    })
    expect(completed.json<TaskListResponse>()).toMatchObject({
      tasks: [{ id: later.id }],
      total: 1
    })

    const sorted = await server.inject({
      method: 'GET',
      url: '/api/v1/tasks?sort=deadlineAsc&page=2&pageSize=1'
    })
    expect(sorted.json<TaskListResponse>()).toMatchObject({
      tasks: [{ id: later.id }],
      total: 2,
      page: 2,
      pageSize: 1
    })
  })

  it('persists tasks and reloads them after the server is recreated', async () => {
    const userDataPath = await createUserDataPath()
    const firstServer = await createTestServer(userDataPath)
    const task = await createTask(firstServer, { sourceImageName: '新しい課題画像.png' })
    const filePath = join(userDataPath, 'data', 'tasks.json')
    const document = JSON.parse(await readFile(filePath, 'utf8')) as {
      version: number
      tasks: Task[]
    }

    expect(document.version).toBe(2)
    expect(document.tasks).toEqual([task])

    await firstServer.close()
    servers.splice(servers.indexOf(firstServer), 1)
    const secondServer = await createTestServer(userDataPath)
    const response = await secondServer.inject({ method: 'GET', url: '/api/v1/tasks' })
    expect(response.json<TaskListResponse>().tasks).toEqual([task])
  })

  it('starts with a legacy task document and returns the migrated task through the API', async () => {
    const userDataPath = await createUserDataPath()
    const filePath = join(userDataPath, 'data', 'tasks.json')
    const legacyTask = {
      id: '11111111-1111-4111-8111-111111111111',
      title: '移行前の日本語課題',
      subject: '数学',
      deadline: '2030-04-10T23:59:00+09:00',
      submissionMethod: 'LMS',
      description: '旧データを失わない',
      status: 'incomplete',
      sourceImageUrl: 'file:///images/legacy.png',
      analysisId: 'analysis-legacy',
      confidence: 'medium',
      calendarSync: { status: 'not_synced' },
      createdAt: '2025-01-01T09:00:00+09:00',
      updatedAt: '2025-01-02T10:00:00+09:00'
    }
    await mkdir(join(userDataPath, 'data'), { recursive: true })
    await writeFile(filePath, JSON.stringify({ version: 1, tasks: [legacyTask] }), 'utf8')

    const server = await createTestServer(userDataPath)
    const response = await server.inject({ method: 'GET', url: '/api/v1/tasks' })
    const migratedTask = response.json<TaskListResponse>().tasks[0]

    expect(response.statusCode).toBe(200)
    expect(migratedTask).toEqual({ ...legacyTask, sourceImageName: null })
    const migratedDocument = JSON.parse(await readFile(filePath, 'utf8')) as { version: number }
    expect(migratedDocument.version).toBe(2)
  })

  it('serializes concurrent writes without losing tasks', async () => {
    const userDataPath = await createUserDataPath()
    const server = await createTestServer(userDataPath)

    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        server.inject({
          method: 'POST',
          url: '/api/v1/tasks',
          payload: {
            title: `同時作成${index}`,
            deadline: `2035-06-${String(index + 1).padStart(2, '0')}T12:00:00+09:00`
          }
        })
      )
    )
    expect(responses.every((response) => response.statusCode === 201)).toBe(true)

    const filePath = join(userDataPath, 'data', 'tasks.json')
    const document = JSON.parse(await readFile(filePath, 'utf8')) as { tasks: Task[] }
    expect(document.tasks).toHaveLength(10)
    expect(new Set(document.tasks.map((task) => task.id)).size).toBe(10)
  })

  it('recovers corrupt task data, reports it safely, and remains writable after restart', async () => {
    const userDataPath = await createUserDataPath()
    const filePath = join(userDataPath, 'data', 'tasks.json')
    const settingsPath = join(userDataPath, 'data', 'settings.json')
    const analysesPath = join(userDataPath, 'data', 'analyses.json')
    const corruptSource = '{ secret task body and invalid JSON'
    const settingsSource = JSON.stringify({ version: 2, apiPort: 3000 })
    const analysesSource = JSON.stringify({ version: 1, analyses: [] })
    await mkdir(join(userDataPath, 'data'), { recursive: true })
    await writeFile(filePath, corruptSource, 'utf8')
    await writeFile(settingsPath, settingsSource, 'utf8')
    await writeFile(analysesPath, analysesSource, 'utf8')

    const firstServer = await createTestServer(userDataPath)
    const emptyList = await firstServer.inject({ method: 'GET', url: '/api/v1/tasks' })
    expect(emptyList.statusCode).toBe(200)
    expect(emptyList.json<TaskListResponse>().tasks).toEqual([])

    const health = await firstServer.inject({ method: 'GET', url: '/api/v1/health' })
    const healthPayload = health.json<ApiHealth>()
    expect(healthPayload.storageRecoveries).toEqual([
      {
        dataType: 'tasks',
        recovered: true,
        recoveredAt: expect.any(String),
        recoveryDataAvailable: true
      }
    ])
    const serializedNotice = JSON.stringify(healthPayload.storageRecoveries)
    expect(serializedNotice).not.toContain(corruptSource)
    expect(serializedNotice).not.toContain(userDataPath)
    expect(serializedNotice).not.toContain('ZodError')

    const task = await createTask(firstServer, { sourceImageName: 'recovered.png' })
    const recoveryDirectory = join(userDataPath, 'data', 'recovery')
    const recoveryFiles = await readdir(recoveryDirectory)
    expect(recoveryFiles).toHaveLength(1)
    expect(await readFile(join(recoveryDirectory, recoveryFiles[0]), 'utf8')).toBe(corruptSource)
    expect(await readFile(settingsPath, 'utf8')).toBe(settingsSource)
    expect(await readFile(analysesPath, 'utf8')).toBe(analysesSource)

    await firstServer.close()
    servers.splice(servers.indexOf(firstServer), 1)
    const secondServer = await createTestServer(userDataPath)
    const reloaded = await secondServer.inject({ method: 'GET', url: '/api/v1/tasks' })
    expect(reloaded.json<TaskListResponse>().tasks).toEqual([task])
    expect(await readdir(recoveryDirectory)).toHaveLength(1)
  })

  it('returns the common 404 response for unexpected paths and methods', async () => {
    const server = await createTestServer()
    const unknownPath = await server.inject({ method: 'GET', url: '/api/v1/not-found' })
    const unknownMethod = await server.inject({ method: 'PUT', url: '/api/v1/tasks' })

    for (const response of [unknownPath, unknownMethod]) {
      expect(response.statusCode).toBe(404)
      expect(response.json<ApiErrorResponse>().error.code).toBe('NOT_FOUND')
    }
  })
})
