import type { AnalysisRecord, AnalysisFile } from '../schemas/assignmentAnalysisSchema'
import { analysisFileSchema } from '../schemas/assignmentAnalysisSchema'
import { AtomicJsonStore } from '../storage/atomicJsonStore'

export class AnalysisRepository {
  private readonly store: AtomicJsonStore<AnalysisFile>
  private analyses: AnalysisRecord[] = []
  private initializePromise: Promise<void> | null = null
  private mutationQueue: Promise<void> = Promise.resolve()

  constructor(filePath: string) {
    this.store = new AtomicJsonStore(filePath, analysisFileSchema, () => ({
      version: 1,
      analyses: []
    }))
  }

  initialize(): Promise<void> {
    if (!this.initializePromise) {
      this.initializePromise = this.store.initialize().then((document) => {
        this.analyses = structuredClone(document.analyses)
      })
    }
    return this.initializePromise
  }

  async findById(analysisId: string): Promise<AnalysisRecord | undefined> {
    await this.initialize()
    await this.mutationQueue
    const record = this.analyses.find((analysis) => analysis.id === analysisId)
    return record ? structuredClone(record) : undefined
  }

  insert(record: AnalysisRecord): Promise<AnalysisRecord> {
    return this.mutate((analyses) => ({ analyses: [record, ...analyses], result: record }))
  }

  update(
    analysisId: string,
    updater: (record: AnalysisRecord) => AnalysisRecord
  ): Promise<AnalysisRecord | undefined> {
    return this.mutate((analyses) => {
      const index = analyses.findIndex((analysis) => analysis.id === analysisId)
      if (index === -1) return { analyses, result: undefined, persist: false }
      const updated = updater(structuredClone(analyses[index]))
      const next = [...analyses]
      next[index] = updated
      return { analyses: next, result: updated }
    })
  }

  async flush(): Promise<void> {
    await this.initializePromise
    await this.mutationQueue
    await this.store.flush()
  }

  private mutate<TResult>(
    mutation: (records: AnalysisRecord[]) => {
      analyses: AnalysisRecord[]
      result: TResult
      persist?: boolean
    }
  ): Promise<TResult> {
    let result: TResult
    const operation = this.mutationQueue
      .catch(() => undefined)
      .then(async () => {
        await this.initialize()
        const outcome = mutation(structuredClone(this.analyses))
        result = outcome.result
        if (outcome.persist === false) return
        await this.store.write({ version: 1, analyses: outcome.analyses })
        this.analyses = structuredClone(outcome.analyses)
      })
    this.mutationQueue = operation
    return operation.then(() => structuredClone(result!))
  }
}
