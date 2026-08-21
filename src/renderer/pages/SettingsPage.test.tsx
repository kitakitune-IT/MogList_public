import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@renderer/components/feedback/ToastProvider'

const hooks = vi.hoisted(() => ({
  query: {
    data: {
      configured: false,
      maskedKey: null as string | null,
      updatedAt: null as string | null
    },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn()
  },
  save: vi.fn(),
  saveState: { isPending: false, isError: false, error: null },
  deleteMutate: vi.fn(),
  deleteState: { isPending: false },
  portQuery: {
    data: { apiPort: 3000 },
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn()
  },
  savePortMutate: vi.fn(),
  savePortState: { isPending: false },
  resetPortMutate: vi.fn(),
  resetPortState: { isPending: false }
}))

vi.mock('@renderer/hooks/useGeminiSettings', () => ({
  useGeminiSettings: () => hooks.query,
  useSaveGeminiApiKey: () => ({ save: hooks.save, ...hooks.saveState }),
  useDeleteGeminiApiKey: () => ({ mutate: hooks.deleteMutate, ...hooks.deleteState }),
  useApiPortSettings: () => hooks.portQuery,
  useSaveApiPort: () => ({ mutate: hooks.savePortMutate, ...hooks.savePortState }),
  useResetApiPort: () => ({ mutate: hooks.resetPortMutate, ...hooks.resetPortState })
}))

import { SettingsPage } from './SettingsPage'

beforeEach(() => {
  hooks.query.data = { configured: false, maskedKey: null, updatedAt: null }
  hooks.saveState.isPending = false
  hooks.deleteState.isPending = false
  hooks.save.mockReset()
  hooks.deleteMutate.mockReset()
  hooks.portQuery.data = { apiPort: 3000 }
  hooks.savePortMutate.mockReset()
  hooks.resetPortMutate.mockReset()
})

function renderPage(): void {
  render(
    <MemoryRouter>
      <ToastProvider>
        <SettingsPage />
      </ToastProvider>
    </MemoryRouter>
  )
}

describe('SettingsPage', () => {
  it('shows an empty password field and unconfigured guidance', () => {
    renderPage()

    const input = screen.getByLabelText('APIキー') as HTMLInputElement
    expect(input.type).toBe('password')
    expect(input.value).toBe('')
    expect(screen.getByText(/APIキーは未設定です/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'APIキーを保存' })).toBeDisabled()
  })

  it('shows only the masked key when configured', () => {
    hooks.query.data = {
      configured: true,
      maskedKey: '••••••••7890',
      updatedAt: '2030-08-01T00:00:00.000Z'
    }
    renderPage()

    expect(screen.getByText('••••••••7890')).toBeInTheDocument()
    expect((screen.getByLabelText('新しいAPIキー') as HTMLInputElement).value).toBe('')
    expect(screen.getByRole('button', { name: 'APIキーを削除' })).toBeInTheDocument()
  })

  it('saves through the secure settings hook and clears the input', async () => {
    hooks.save.mockResolvedValue({
      configured: true,
      maskedKey: '••••••••7890',
      updatedAt: '2030-08-01T00:00:00.000Z'
    })
    renderPage()

    const input = screen.getByLabelText('APIキー') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'test-key-value-1234567890' } })
    fireEvent.click(screen.getByRole('button', { name: 'APIキーを保存' }))

    await waitFor(() =>
      expect(hooks.save).toHaveBeenCalledWith('test-key-value-1234567890')
    )
    await waitFor(() => expect(input.value).toBe(''))
    expect(screen.getByText('Gemini APIキーを保存しました。')).toBeInTheDocument()
  })

  it('confirms deletion and reports success', async () => {
    hooks.query.data = {
      configured: true,
      maskedKey: '••••••••7890',
      updatedAt: '2030-08-01T00:00:00.000Z'
    }
    hooks.deleteMutate.mockImplementation((_input, options) => options.onSuccess())
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: 'APIキーを削除' }))
    fireEvent.click(screen.getByRole('button', { name: '削除する' }))

    await waitFor(() => expect(hooks.deleteMutate).toHaveBeenCalled())
    expect(screen.getByText('Gemini APIキーを削除しました。')).toBeInTheDocument()
  })

  it('shows the current port and the caution text', () => {
    renderPage()
    expect(screen.getByRole('spinbutton', { name: 'ポート番号' })).toHaveValue(3000)
    expect(screen.getByText('わからない場合は触らないでね！')).toBeInTheDocument()
  })

  it('saves a valid port and explains that restart is required', async () => {
    hooks.savePortMutate.mockImplementation((apiPort, options) => options.onSuccess({ apiPort }))
    renderPage()
    const input = screen.getByRole('spinbutton', { name: 'ポート番号' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '4000' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => expect(hooks.savePortMutate).toHaveBeenCalledWith(4000, expect.any(Object)))
    expect(screen.getByText('変更はMoguLisの再起動後に反映されます。')).toBeInTheDocument()
  })

  it('rejects an invalid port before calling the API', () => {
    renderPage()
    const input = screen.getByRole('spinbutton', { name: 'ポート番号' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '1023' } })
    fireEvent.submit(input.closest('form')!)
    expect(screen.getByText('1024～65535の整数を入力してください。')).toBeInTheDocument()
    expect(hooks.savePortMutate).not.toHaveBeenCalled()
  })

  it('resets only the port to 3000 and marks restart required', async () => {
    hooks.portQuery.data = { apiPort: 4000 }
    hooks.resetPortMutate.mockImplementation((_input, options) => options.onSuccess({ apiPort: 3000 }))
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '3000に戻す' }))
    await waitFor(() => expect(hooks.resetPortMutate).toHaveBeenCalled())
    expect(screen.getByRole('spinbutton', { name: 'ポート番号' })).toHaveValue(3000)
    expect(screen.getByText('変更はMoguLisの再起動後に反映されます。')).toBeInTheDocument()
  })
})

