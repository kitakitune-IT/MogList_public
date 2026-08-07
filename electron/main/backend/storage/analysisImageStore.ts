import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import type { AnalysisInput, AnalysisInputKind } from '../services/analysisInput'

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
  private readonly imageRoot: string
  private readonly nonImageRoot: string

  constructor(imageDirectory: string, nonImageDirectory: string = imageDirectory) {
    this.imageRoot = resolve(imageDirectory)
    this.nonImageRoot = resolve(nonImageDirectory)
  }

  async save(analysisId: string, input: AnalysisInput): Promise<string> {
    const fileName = `${analysisId}.${extensionFor(input)}`
    const filePath = this.safePath(input.kind, fileName)
    const temporaryPath = join(
      dirname(filePath),
      `.${basename(filePath)}.${process.pid}.${randomUUID()}.tmp`
    )
    try {
      await mkdir(dirname(filePath), { recursive: true })
      await writeFile(temporaryPath, input.kind === 'text' ? input.text : input.data, {
        flag: 'wx'
      })
      await rename(temporaryPath, filePath)
      return fileName
    } catch (error) {
      await rm(temporaryPath, { force: true }).catch(() => undefined)
      throw new AnalysisImageStoreError('write', { cause: error })
    }
  }

  async read(kind: AnalysisInputKind, fileName: string): Promise<Buffer> {
    try {
      return await readFile(this.safePath(kind, fileName))
    } catch (error) {
      if (error instanceof AnalysisImageStoreError) throw error
      throw new AnalysisImageStoreError('read', { cause: error })
    }
  }

  private safePath(kind: AnalysisInputKind, fileName: string): string {
    if (basename(fileName) !== fileName) {
      throw new AnalysisImageStoreError('read')
    }
    const root = kind === 'image' ? this.imageRoot : this.nonImageRoot
    const filePath = resolve(root, fileName)
    if (dirname(filePath) !== root) {
      throw new AnalysisImageStoreError('read')
    }
    return filePath
  }
}

function extensionFor(input: AnalysisInput): string {
  if (input.kind === 'image') return extensionByMimeType[input.mimeType]
  return input.kind === 'pdf' ? 'pdf' : 'txt'
}
