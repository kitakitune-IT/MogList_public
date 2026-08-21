import {
  apiPortSchema,
  createDefaultSettingsFile,
  migrateSettingsFile,
  settingsFileSchema,
  type EncryptedGeminiApiKey,
  type SettingsFile
} from '../schemas/settingsSchema'
import { AtomicJsonStore } from '../storage/atomicJsonStore'

export class SettingsRepository {
  private readonly store: AtomicJsonStore<SettingsFile>
  private document: SettingsFile = createDefaultSettingsFile()
  private initializePromise: Promise<void> | null = null
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(filePath: string) {
    this.store = new AtomicJsonStore(filePath, settingsFileSchema, createDefaultSettingsFile, {
      migrate: migrateSettingsFile
    })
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

  async getApiPort(): Promise<number> {
    await this.initialize()
    await this.mutationQueue
    return this.document.apiPort
  }

  saveGeminiApiKey(geminiApiKey: EncryptedGeminiApiKey): Promise<void> {
    return this.mutate((document) => ({ ...document, geminiApiKey }))
  }

  deleteGeminiApiKey(): Promise<void> {
    return this.mutate((document) => {
      const { geminiApiKey: _removed, ...remaining } = document
      return remaining
    })
  }

  saveApiPort(apiPort: number): Promise<void> {
    return this.mutate((document) => ({
      ...document,
      apiPort: apiPortSchema.parse(apiPort)
    }))
  }

  resetApiPort(): Promise<void> {
    return this.mutate((document) => ({
      ...document,
      apiPort: createDefaultSettingsFile().apiPort
    }))
  }

  async flush(): Promise<void> {
    if (this.initializePromise) await this.initializePromise
    await this.mutationQueue
    await this.store.flush()
  }

  private mutate(update: (document: SettingsFile) => SettingsFile): Promise<void> {
    const operation = this.mutationQueue
      .catch(() => undefined)
      .then(async () => {
        await this.initialize()
        const document = update(structuredClone(this.document))
        await this.store.write(document)
        this.document = structuredClone(document)
      })
    this.mutationQueue = operation
    return operation
  }
}
