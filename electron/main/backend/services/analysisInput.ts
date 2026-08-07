import type { SupportedImageMimeType } from '../storage/analysisImageStore'

export type AnalysisInput =
  | {
      kind: 'image'
      mimeType: SupportedImageMimeType
      data: Buffer
    }
  | {
      kind: 'pdf'
      mimeType: 'application/pdf'
      data: Buffer
    }
  | {
      kind: 'text'
      text: string
    }

export type AnalysisInputKind = AnalysisInput['kind']
export type StoredAnalysisMimeType =
  | SupportedImageMimeType
  | 'application/pdf'
  | 'text/plain'

export function analysisInputMimeType(input: AnalysisInput): StoredAnalysisMimeType {
  return input.kind === 'text' ? 'text/plain' : input.mimeType
}
