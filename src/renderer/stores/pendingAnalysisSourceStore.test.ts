import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePendingAnalysisSourceStore } from './pendingAnalysisSourceStore'

const originalRevokeObjectUrl = URL.revokeObjectURL

beforeEach(() => {
  usePendingAnalysisSourceStore.setState({ pendingSource: null })
})

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    value: originalRevokeObjectUrl
  })
})

describe('pending analysis source store', () => {
  it('keeps one source and revokes an old image preview when the kind changes', () => {
    const revoke = vi.fn()
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revoke })
    const image = {
      kind: 'image' as const,
      file: new File(['image'], 'old.png', { type: 'image/png' }),
      previewUrl: 'blob:old-image'
    }
    const pdf = {
      kind: 'pdf' as const,
      file: new File(['%PDF-'], 'new.pdf', { type: 'application/pdf' })
    }

    usePendingAnalysisSourceStore.getState().setPendingSource(image)
    usePendingAnalysisSourceStore.getState().setPendingSource(pdf)
    expect(revoke).toHaveBeenCalledWith('blob:old-image')
    expect(usePendingAnalysisSourceStore.getState().pendingSource).toBe(pdf)

    usePendingAnalysisSourceStore.getState().setPendingSource({ kind: 'text', text: '次の課題' })
    expect(usePendingAnalysisSourceStore.getState().pendingSource).toEqual({ kind: 'text', text: '次の課題' })
  })
})
