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

export class AtomicJsonStore<T> {
  private writeQueue: Promise<void> = Promise.resolve()

  constructor(
    private readonly filePath: string,
    private readonly schema: ZodType<T>,
    private readonly createInitialValue: () => T
  ) {}

  async initialize(): Promise<T> {
    try {
      await mkdir(dirname(this.filePath), { recursive: true })
      const source = await readFile(this.filePath, 'utf8')
      return this.schema.parse(JSON.parse(source))
    } catch (error) {
      if (isFileNotFound(error)) {
        const initialValue = this.createInitialValue()
        await this.write(initialValue)
        return initialValue
      }
      if (error instanceof AtomicJsonStoreError) throw error
      throw new AtomicJsonStoreError('read', { cause: error })
    }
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
      await rename(temporaryPath, this.filePath)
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
