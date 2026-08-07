import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMascotStore } from '@renderer/stores/mascotStore'

vi.mock('./useMascotTaskTier', () => ({ useMascotTaskTier: () => 'task0' }))

import { MascotApp } from './MascotApp'

const desktop = {
  getMascotPosition: vi.fn().mockResolvedValue({ x: 0, y: 0 }),
  onScreenshotEaten: vi.fn(() => vi.fn()),
  onScreenshotDragging: vi.fn(() => vi.fn()),
  onMascotEvent: vi.fn(() => vi.fn()),
  openMainWindowAtRoute: vi.fn().mockResolvedValue(undefined),
  captureScreenRegion: vi.fn().mockResolvedValue(null),
  showScreenshotPreview: vi.fn().mockResolvedValue(undefined),
  hideMascotWindow: vi.fn().mockResolvedValue(undefined),
  moveMascotWindow: vi.fn().mockResolvedValue(undefined),
  openMainWindowWithImageData: vi.fn().mockResolvedValue(undefined)
}

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(File.prototype, 'arrayBuffer', {
    configurable: true,
    value: vi.fn().mockResolvedValue(new ArrayBuffer(8))
  })
  useMascotStore.setState({ state: 'idle', menuOpen: true })
  Object.defineProperty(window, 'mogulis', {
    configurable: true,
    value: desktop as unknown as Window['mogulis']
  })
})

describe('MascotApp menu actions', () => {
  it.each([
    ['テキスト', '/analyze/text'],
    ['PDF', '/analyze/pdf'],
    ['タスク確認', '/tasks']
  ])('opens %s in the existing main window route', async (label, route) => {
    render(<MascotApp />)
    fireEvent.click(screen.getByRole('button', { name: label }))
    await waitFor(() => expect(desktop.openMainWindowAtRoute).toHaveBeenCalledWith(route))
    expect(useMascotStore.getState().menuOpen).toBe(false)
  })

  it('keeps the existing screenshot capture event', async () => {
    render(<MascotApp />)
    fireEvent.click(screen.getByRole('button', { name: 'スクショ' }))
    await waitFor(() => expect(desktop.captureScreenRegion).toHaveBeenCalledTimes(1))
  })

  it('keeps the existing minimize event', async () => {
    render(<MascotApp />)
    fireEvent.click(screen.getByRole('button', { name: 'しまう' }))
    await waitFor(() => expect(desktop.hideMascotWindow).toHaveBeenCalledTimes(1))
  })
})

describe('MascotApp file drop', () => {
  it.each([
    ['PNG', 'image/png', 'task.png'],
    ['JPEG', 'image/jpeg', 'task.jpg'],
    ['WebP', 'image/webp', 'task.webp'],
    ['PDF', 'application/pdf', 'task.pdf']
  ])('hands %s bytes to the existing IPC path', async (_label, type, name) => {
    const file = new File(['source'], name, { type })
    const data = new ArrayBuffer(6)
    Object.defineProperty(file, 'arrayBuffer', { value: vi.fn().mockResolvedValue(data) })
    render(<MascotApp />)

    fireEvent.drop(screen.getByRole('button', { name: 'もぐた' }), {
      dataTransfer: { files: [file] }
    })

    await waitFor(() =>
      expect(desktop.openMainWindowWithImageData).toHaveBeenCalledWith({ name, type, data })
    )
  })

  it('normalizes an empty PDF MIME before handing it to IPC', async () => {
    const file = new File(['%PDF-1.7'], 'task.pdf', { type: '' })
    render(<MascotApp />)
    fireEvent.drop(screen.getByRole('button', { name: 'もぐた' }), {
      dataTransfer: { files: [file] }
    })

    await waitFor(() =>
      expect(desktop.openMainWindowWithImageData).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'task.pdf', type: 'application/pdf' })
      )
    )
  })

  it('rejects unsupported files without invoking IPC', async () => {
    const file = new File(['plain text'], 'notes.txt', { type: 'text/plain' })
    render(<MascotApp />)
    fireEvent.drop(screen.getByRole('button', { name: 'もぐた' }), {
      dataTransfer: { files: [file] }
    })

    expect(await screen.findByText(/対応していないファイル形式/)).toBeInTheDocument()
    expect(desktop.openMainWindowWithImageData).not.toHaveBeenCalled()
    expect(useMascotStore.getState().state).toBe('error')
  })
})
