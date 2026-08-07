import { create } from 'zustand'

export type PendingAnalysisSource =
  | {
      kind: 'image'
      file: File
      previewUrl: string
    }
  | {
      kind: 'pdf'
      file: File
    }
  | {
      kind: 'text'
      text: string
    }

interface PendingAnalysisSourceState {
  pendingSource: PendingAnalysisSource | null
  setPendingSource: (source: PendingAnalysisSource | null) => void
}

function revokePreview(source: PendingAnalysisSource | null): void {
  if (
    source?.kind === 'image' &&
    source.previewUrl.startsWith('blob:') &&
    typeof URL.revokeObjectURL === 'function'
  ) {
    URL.revokeObjectURL(source.previewUrl)
  }
}

/** Keeps exactly one source for the next analysis and releases replaced image previews. */
export const usePendingAnalysisSourceStore = create<PendingAnalysisSourceState>((set, get) => ({
  pendingSource: null,
  setPendingSource: (pendingSource) => {
    const previous = get().pendingSource
    if (previous !== pendingSource) revokePreview(previous)
    set({ pendingSource })
  }
}))
