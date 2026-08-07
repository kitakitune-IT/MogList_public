import { act, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PendingImagePayload } from '@shared/types/electron'

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  setPendingSource: vi.fn(),
  callback: null as ((payload: PendingImagePayload) => void) | null
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => state.navigate }
})

vi.mock('@renderer/stores/pendingAnalysisSourceStore', () => ({
  usePendingAnalysisSourceStore: (selector: (value: { setPendingSource: typeof state.setPendingSource }) => unknown) =>
    selector({ setPendingSource: state.setPendingSource })
}))

import { PendingImageListener } from './PendingImageListener'

const readFile = vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3]).buffer)

beforeEach(() => {
  vi.clearAllMocks()
  state.callback = null
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:preview')
  })
  Object.defineProperty(window, 'mogulis', {
    configurable: true,
    value: {
      onPendingImage: vi.fn((callback: (payload: PendingImagePayload) => void) => {
        state.callback = callback
        return vi.fn()
      }),
      readFile
    } as unknown as Window['mogulis']
  })
})

async function handOff(mimeType: string, fileName: string): Promise<void> {
  render(<PendingImageListener />)
  expect(state.callback).not.toBeNull()
  act(() => {
    state.callback?.({ fileUrl: 'file:///temp/source', filePath: 'temp/source', fileName, mimeType })
  })
  await waitFor(() => expect(state.navigate).toHaveBeenCalledWith('/analyzing'))
}

describe('PendingImageListener', () => {
  it.each([
    ['image/png', 'screenshot.png'],
    ['image/jpeg', 'photo.jpg'],
    ['image/webp', 'capture.webp']
  ])('keeps %s on the image path with a preview URL', async (mimeType, fileName) => {
    await handOff(mimeType, fileName)
    expect(state.setPendingSource).toHaveBeenCalledWith({
      kind: 'image',
      file: expect.objectContaining({ name: fileName, type: mimeType }),
      previewUrl: 'blob:preview'
    })
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1)
  })

  it('routes application/pdf to the PDF source without creating an image preview', async () => {
    await handOff('application/pdf', '課題.pdf')
    expect(state.setPendingSource).toHaveBeenCalledWith({
      kind: 'pdf',
      file: expect.objectContaining({ name: '課題.pdf', type: 'application/pdf' })
    })
    expect(URL.createObjectURL).not.toHaveBeenCalled()
  })

  it('clears the source and still leaves the spinner route when reading fails', async () => {
    readFile.mockRejectedValueOnce(new Error('read failed'))
    await handOff('application/pdf', '課題.pdf')
    expect(state.setPendingSource).toHaveBeenCalledWith(null)
  })
})
