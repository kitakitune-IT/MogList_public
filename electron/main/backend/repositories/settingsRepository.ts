import {
  settingsFileSchema,
  type EncryptedGeminiApiKey,
  type SettingsFile
} from '../schemas/settingsSchema'
import { AtomicJsonStore } from '../storage/atomicJsonStore'

export class SettingsRepository {
  private readonly store: AtomicJsonStore<SettingsFile>
  private document: SettingsFile = { version: 1 }
  private initializePromise: Promise<void> | null = null
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(filePath: string) {
    this.store = new AtomicJsonStore(filePath, settingsFileSchema, () => ({ version: 1 }))
  }

  initialize(): Promise<void> {
    if (!this.initializePromise) {
      this.initializePromise = this.store.initialize().then((document) => {
        this.document = structuredClone(document)
      })
    }
    return this.initializePromise
  }

  async getGeminiApiKey(): Promise<EncryptedGeminiApiKey | undefined> {
    await this.initialize()
    await this.mutationQueue
    return this.document.geminiApiKey
      ? structuredClone(this.document.geminiApiKey)
      : undefined
  }

  saveGeminiApiKey(geminiApiKey: EncryptedGeminiApiKey): Promise<void> {
    return this.mutate({ version: 1, geminiApiKey })
  }

  deleteGeminiApiKey(): Promise<void> {
    return this.mutate({ version: 1 })
  }

  async flush(): Promise<void> {
    if (this.initializePromise) await this.initializePromise
    await this.mutationQueue
    await this.store.flush()
  }

  private mutate(document: SettingsFile): Promise<void> {
    const operation = this.mutationQueue
      .catch(() => undefined)
      .then(async () => {
        await this.initialize()
        await this.store.write(document)
        this.document = structuredClone(document)
      })
    this.mutationQueue = operation
    return operation
  }
}
