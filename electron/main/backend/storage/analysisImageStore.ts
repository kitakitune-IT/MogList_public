import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'

export type SupportedImageMimeType = 'image/png' | 'image/jpeg' | 'image/webp'

const extensionByMimeType: Record<SupportedImageMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp'
}

export class AnalysisImageStoreError extends Error {
  constructor(
    readonly operation: 'read' | 'write',
    options?: ErrorOptions
  ) {
    super(operation === 'read' ? '画像を読み込めませんでした。' : '画像を保存できませんでした。', options)
    this.name = 'AnalysisImageStoreError'
  }
}

export class AnalysisImageStore {
  private readonly root: string

  constructor(directory: string) {
    this.root = resolve(directory)
  }

  async save(
    analysisId: string,
    mimeType: SupportedImageMimeType,
    image: Buffer
  ): Promise<string> {
    const fileName = `${analysisId}.${extensionByMimeType[mimeType]}`
    const filePath = this.safePath(fileName)
    const temporaryPath = join(
      dirname(filePath),
      `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`
    )
    try {
      await mkdir(this.root, { recursive: true })
      await writeFile(temporaryPath, image, { flag: 'wx' })
      await rename(temporaryPath, filePath)
      return fileName
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
      throw new AnalysisImageStoreError('write', { cause: error })
    }
  }

  async read(fileName: string): Promise<Buffer> {
    try {
      return await readFile(this.safePath(fileName))
    } catch (error) {
      if (error instanceof AnalysisImageStoreError) throw error
      throw new AnalysisImageStoreError('read', { cause: error })
    }
  }

  private safePath(fileName: string): string {
    if (basename(fileName) !== fileName) {
      throw new AnalysisImageStoreError('read')
    }
    const filePath = resolve(this.root, fileName)
    if (dirname(filePath) !== this.root) {
      throw new AnalysisImageStoreError('read')
    }
    return filePath
  }
}
