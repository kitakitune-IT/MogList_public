// @vitest-environment node

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Task } from '@shared/types/api'
import { migrateTaskFile, taskFileSchema, type TaskFile } from '../schemas/taskSchema'
import { AtomicJsonStore, AtomicJsonStoreError } from '../storage/atomicJsonStore'
import { TaskRepository } from './taskRepository'

const temporaryDirectories: string[] = []

const legacyTask = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '日本語の旧課題',
  subject: '国語',
  deadline: '2030-04-10T23:59:00+09:00',
  submissionMethod: '教室で提出',
  description: '旧形式の説明を維持する',
  status: 'incomplete' as const,
  sourceImageUrl: 'file:///images/legacy.png',
  analysisId: 'analysis-legacy',
  confidence: 'high' as const,
  calendarSync: { status: 'not_synced' as const },
  createdAt: '2025-01-01T09:00:00+09:00',
  updatedAt: '2025-01-02T10:00:00+09:00'
}

const secondLegacyTask = {
  ...legacyTask,
  id: '22222222-2222-4222-8222-222222222222',
  title: '二件目の課題',
  status: 'completed' as const,
  sourceImageUrl: null,
  analysisId: null,
  confidence: null,
  calendarSync: null
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createFilePath(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'mogulis-task-repository-test-'))
  temporaryDirectories.push(directory)
  return join(directory, 'tasks.json')
}

async function readDocument(filePath: string): Promise<unknown> {
  return JSON.parse(await readFile(filePath, 'utf8')) as unknown
}

async function readRecoveryFileNames(filePath: string): Promise<string[]> {
  try {
    return await readdir(join(dirname(filePath), 'recovery'))
  } catch (error) {
    if (
      error instanceof Error &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code === 'ENOENT'
    ) {
      return []
    }
    throw error
  }
}

describe('TaskRepository task document migration', () => {
  it('creates an empty version 2 document when the file does not exist', async () => {
    const filePath = await createFilePath()
    const repository = new TaskRepository(filePath)

    await repository.initialize()

    expect(await repository.list()).toEqual([])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [] })
    expect(await readRecoveryFileNames(filePath)).toEqual([])
  })

  it('migrates an empty version 1 document', async () => {
    const filePath = await createFilePath()
    await writeFile(filePath, JSON.stringify({ version: 1, tasks: [] }), 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual([])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [] })
    expect(await readRecoveryFileNames(filePath)).toEqual([])
  })

  it('adds a null sourceImageName while preserving every legacy field and Japanese text', async () => {
    const filePath = await createFilePath()
    await writeFile(filePath, JSON.stringify({ version: 1, tasks: [legacyTask] }), 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    const expectedTask: Task = { ...legacyTask, sourceImageName: null }
    expect(await repository.list()).toEqual([expectedTask])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [expectedTask] })
  })

  it('migrates multiple legacy tasks and can reload the migrated document', async () => {
    const filePath = await createFilePath()
    await writeFile(
      filePath,
      JSON.stringify({ version: 1, tasks: [legacyTask, secondLegacyTask] }),
      'utf8'
    )

    const firstRepository = new TaskRepository(filePath)
    await firstRepository.initialize()
    const expectedTasks: Task[] = [
      { ...legacyTask, sourceImageName: null },
      { ...secondLegacyTask, sourceImageName: null }
    ]
    expect(await firstRepository.list()).toEqual(expectedTasks)

    const secondRepository = new TaskRepository(filePath)
    await secondRepository.initialize()
    expect(await secondRepository.list()).toEqual(expectedTasks)
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: expectedTasks })
  })

  it('preserves sourceImageName already stored in a version 1 document', async () => {
    const filePath = await createFilePath()
    const task = { ...legacyTask, sourceImageName: '課題画像.png' }
    await writeFile(filePath, JSON.stringify({ version: 1, tasks: [task] }), 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual([task])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [task] })
  })

  it('reads a current version 2 document without rewriting it', async () => {
    const filePath = await createFilePath()
    const document = {
      version: 2,
      tasks: [{ ...legacyTask, sourceImageName: 'current.png' }]
    }
    const originalSource = JSON.stringify(document)
    await writeFile(filePath, originalSource, 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual(document.tasks)
    expect(await readFile(filePath, 'utf8')).toBe(originalSource)
    expect(await readRecoveryFileNames(filePath)).toEqual([])
  })

  it('reads valid version 2 JSON with a UTF-8 BOM without rewriting or recovering it', async () => {
    const filePath = await createFilePath()
    const document = {
      version: 2,
      tasks: [{ ...legacyTask, sourceImageName: null }]
    }
    const originalSource = `\uFEFF${JSON.stringify(document)}`
    await writeFile(filePath, originalSource, 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual(document.tasks)
    expect(await readFile(filePath, 'utf8')).toBe(originalSource)
    expect(await readRecoveryFileNames(filePath)).toEqual([])
  })

  it('quarantines corrupt JSON, preserves its contents, and creates an empty version 2 document', async () => {
    const filePath = await createFilePath()
    const originalSource = '{ invalid JSON'
    await writeFile(filePath, originalSource, 'utf8')
    const notices: unknown[] = []

    const repository = new TaskRepository(filePath, {
      onRecovered: (notice) => notices.push(notice)
    })
    await repository.initialize()

    expect(await repository.list()).toEqual([])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [] })
    const recoveryFiles = await readRecoveryFileNames(filePath)
    expect(recoveryFiles).toHaveLength(1)
    expect(recoveryFiles[0]).toMatch(/^tasks\.corrupt-.+\-[0-9a-f-]{36}\.json$/)
    expect(await readFile(join(dirname(filePath), 'recovery', recoveryFiles[0]), 'utf8')).toBe(
      originalSource
    )
    expect(notices).toEqual([
      {
        dataType: 'tasks',
        recovered: true,
        recoveredAt: expect.any(String),
        recoveryDataAvailable: true
      }
    ])
  })

  it('quarantines invalid version 1 data and continues with an empty document', async () => {
    const filePath = await createFilePath()
    const originalSource = JSON.stringify({
      version: 1,
      tasks: [{ ...legacyTask, title: undefined }]
    })
    await writeFile(filePath, originalSource, 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual([])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [] })
    expect(await readRecoveryFileNames(filePath)).toHaveLength(1)
  })

  it('quarantines an unknown document version instead of migrating it', async () => {
    const filePath = await createFilePath()
    const originalSource = JSON.stringify({ version: 99, tasks: [legacyTask] })
    await writeFile(filePath, originalSource, 'utf8')

    const repository = new TaskRepository(filePath)
    await repository.initialize()

    expect(await repository.list()).toEqual([])
    expect(await readDocument(filePath)).toEqual({ version: 2, tasks: [] })
    expect(await readRecoveryFileNames(filePath)).toHaveLength(1)
  })

  it('does not create another recovery file after restarting from the recovered document', async () => {
    const filePath = await createFilePath()
    await writeFile(filePath, '{ broken once', 'utf8')

    const firstRepository = new TaskRepository(filePath)
    await firstRepository.initialize()
    expect(await readRecoveryFileNames(filePath)).toHaveLength(1)

    const secondRepository = new TaskRepository(filePath)
    await secondRepository.initialize()
    expect(await secondRepository.list()).toEqual([])
    expect(await readRecoveryFileNames(filePath)).toHaveLength(1)
  })

  it('keeps the original file when the atomic migration replacement fails', async () => {
    const filePath = await createFilePath()
    const originalSource = JSON.stringify({ version: 1, tasks: [legacyTask] })
    await writeFile(filePath, originalSource, 'utf8')
    const store = new AtomicJsonStore<TaskFile>(
      filePath,
      taskFileSchema,
      () => ({ version: 2, tasks: [] }),
      {
        migrate: migrateTaskFile,
        replaceFile: async () => {
          throw new Error('simulated replacement failure')
        },
        recovery: { dataType: 'tasks' }
      }
    )

    let initializationError: unknown
    try {
      await store.initialize()
    } catch (error) {
      initializationError = error
    }
    expect(initializationError).toBeInstanceOf(AtomicJsonStoreError)
    expect(initializationError).toMatchObject({ operation: 'read' })
    expect(await readFile(filePath, 'utf8')).toBe(originalSource)
    expect(await readdir(dirname(filePath))).toEqual(['tasks.json'])
  })

  it('does not overwrite the original file when quarantine fails', async () => {
    const filePath = await createFilePath()
    const originalSource = '{ cannot quarantine'
    await writeFile(filePath, originalSource, 'utf8')
    const store = new AtomicJsonStore<TaskFile>(
      filePath,
      taskFileSchema,
      () => ({ version: 2, tasks: [] }),
      {
        migrate: migrateTaskFile,
        recovery: {
          dataType: 'tasks',
          quarantineFile: async () => {
            throw new Error('simulated quarantine failure')
          }
        }
      }
    )

    await expect(store.initialize()).rejects.toMatchObject({ operation: 'read' })
    expect(await readFile(filePath, 'utf8')).toBe(originalSource)
    expect(await readRecoveryFileNames(filePath)).toEqual([])
  })

  it('fails initialization but keeps the quarantined data when empty document saving fails', async () => {
    const filePath = await createFilePath()
    const originalSource = '{ quarantine before write failure'
    await writeFile(filePath, originalSource, 'utf8')
    const store = new AtomicJsonStore<TaskFile>(
      filePath,
      taskFileSchema,
      () => ({ version: 2, tasks: [] }),
      {
        migrate: migrateTaskFile,
        replaceFile: async () => {
          throw new Error('simulated empty document write failure')
        },
        recovery: { dataType: 'tasks' }
      }
    )

    await expect(store.initialize()).rejects.toMatchObject({ operation: 'write' })
    await expect(readFile(filePath, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    const recoveryFiles = await readRecoveryFileNames(filePath)
    expect(recoveryFiles).toHaveLength(1)
    expect(await readFile(join(dirname(filePath), 'recovery', recoveryFiles[0]), 'utf8')).toBe(
      originalSource
    )
  })
})
