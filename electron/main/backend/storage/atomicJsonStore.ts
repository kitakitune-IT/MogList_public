import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import type { ZodType } from 'zod'

export type StorageOperation = 'read' | 'write'

export class AtomicJsonStoreError extends Error {
  constructor(
    readonly operation: StorageOperation,
    options?: ErrorOptions
  ) {
    super(
      operation === 'read' ? '保存データを読み込めませんでした。' : '保存データを書き込めませんでした。',
      options
    )
    this.name = 'AtomicJsonStoreError'
  }
}

export interface AtomicJsonStoreMigration<T> {
  value: T
  migrated: boolean
}

export type AtomicJsonStoreDataType = 'tasks' | 'settings' | 'analyses'

export interface AtomicJsonStoreRecoveryNotice {
  dataType: AtomicJsonStoreDataType
  recovered: true
  recoveredAt: string
  recoveryDataAvailable: true
}

export interface AtomicJsonStoreRecoveryOptions {
  dataType: AtomicJsonStoreDataType
  onRecovered?: (notice: AtomicJsonStoreRecoveryNotice) => void
  quarantineFile?: (filePath: string, recoveryPath: string) => Promise<void>
  now?: () => Date
}

export interface AtomicJsonStoreOptions<T> {
  migrate?: (value: unknown) => AtomicJsonStoreMigration<T>
  replaceFile?: (temporaryPath: string, filePath: string) => Promise<void>
  recovery?: AtomicJsonStoreRecoveryOptions
}

export class AtomicJsonStore<T> {
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly filePath: string,
    private readonly schema: ZodType<T>,
    private readonly createInitialValue: () => T,
    private readonly options: AtomicJsonStoreOptions<T> = {}
  ) {}

  async initialize(): Promise<T> {
    try {
      await mkdir(dirname(this.filePath), { recursive: true })
    } catch (error) {
      throw new AtomicJsonStoreError('read', { cause: error })
    }

    let source: Buffer
    try {
      source = await readFile(this.filePath)
    } catch (error) {
      if (isFileNotFound(error)) {
        const initialValue = this.createInitialValue()
        await this.write(initialValue)
        return initialValue
      }
      throw new AtomicJsonStoreError('read', { cause: error })
    }

    let result: AtomicJsonStoreMigration<T>
    try {
      const decodedSource = stripUtf8Bom(source.toString('utf8'))
      const parsedSource: unknown = JSON.parse(decodedSource)
      result = this.options.migrate?.(parsedSource) ?? {
        value: this.schema.parse(parsedSource),
        migrated: false
      }
      result.value = this.schema.parse(result.value)
    } catch (error) {
      return this.recoverFromInvalidData(error)
    }

    if (result.migrated) {
      try {
        await this.write(result.value)
      } catch (error) {
        throw new AtomicJsonStoreError('read', { cause: error })
      }
    }

    return result.value
  }

  write(value: T): Promise<void> {
    const operation = this.writeQueue
      .catch(() => undefined)
      .then(() => this.writeAtomically(value))
    this.writeQueue = operation
    return operation
  }

  async flush(): Promise<void> {
    await this.writeQueue
  }

  private async recoverFromInvalidData(cause: unknown): Promise<T> {
    const recovery = this.options.recovery
    if (!recovery) throw new AtomicJsonStoreError('read', { cause })

    let initialValue: T
    let recoveredAt: string
    let recoveryPath: string
    try {
      initialValue = this.schema.parse(this.createInitialValue())
      recoveredAt = (recovery.now?.() ?? new Date()).toISOString()
      const timestamp = recoveredAt.replace(/[:.]/g, '-')
      const recoveryDirectory = join(dirname(this.filePath), 'recovery')
      recoveryPath = join(
        recoveryDirectory,
        `${recovery.dataType}.corrupt-${timestamp}-${randomUUID()}.json`
      )
      await mkdir(recoveryDirectory, { recursive: true })
      await (recovery.quarantineFile ?? rename)(this.filePath, recoveryPath)
    } catch (error) {
      throw new AtomicJsonStoreError('read', { cause: error })
    }

    await this.write(initialValue)
    const notice: AtomicJsonStoreRecoveryNotice = {
      dataType: recovery.dataType,
      recovered: true,
      recoveredAt,
      recoveryDataAvailable: true
    }
    try {
      recovery.onRecovered?.(notice)
    } catch {
      // Recovery has already completed; notification is best-effort.
    }
    return initialValue
  }

  private async writeAtomically(value: T): Promise<void> {
    const directory = dirname(this.filePath)
    const temporaryPath = join(
      directory,
      `.${basename(this.filePath)}.${process.pid}.${randomUUID()}.tmp`
    )

    try {
      await mkdir(directory, { recursive: true })
      const validatedValue = this.schema.parse(value)
      await writeFile(temporaryPath, `${JSON.stringify(validatedValue, null, 2)}\n`, 'utf8')
      await (this.options.replaceFile ?? rename)(temporaryPath, this.filePath)
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
      throw new AtomicJsonStoreError('write', { cause: error })
    }
  }
}

function isFileNotFound(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  )
}

function stripUtf8Bom(source: string): string {
  return source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
}
