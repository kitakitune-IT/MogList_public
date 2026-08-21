import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, type AssignmentAnalysis } from '@shared/types/api'

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  mutate: vi.fn(),
  reset: vi.fn(),
  setCurrentAnalysis: vi.fn(),
  setPendingSource: vi.fn(),
  notifyMascotEvent: vi.fn(),
  delay: vi.fn(),
  pendingSource: null as
    | { kind: 'image'; file: File; previewUrl: string }
    | { kind: 'pdf'; file: File }
    | { kind: 'text'; text: string }
    | null
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => state.navigate }
})

vi.mock('@renderer/stores/pendingAnalysisSourceStore', () => ({
  usePendingAnalysisSourceStore: (selector: (value: {
    pendingSource: typeof state.pendingSource
    setPendingSource: typeof state.setPendingSource
  }) => unknown) => selector({
    pendingSource: state.pendingSource,
    setPendingSource: state.setPendingSource
  })
}))

vi.mock('@renderer/stores/analysisStore', () => ({
  useAnalysisStore: (selector: (value: { setCurrentAnalysis: typeof state.setCurrentAnalysis }) => unknown) =>
    selector({ setCurrentAnalysis: state.setCurrentAnalysis })
}))

vi.mock('@renderer/hooks/useAnalysis', () => ({
  useAnalyzeAssignment: () => ({ mutateAsync: state.mutate, reset: state.reset })
}))

vi.mock('@renderer/lib/delay', () => ({ delay: state.delay }))

import { AnalyzingPage, MIN_ANALYSIS_MS } from './AnalyzingPage'

const completed: AssignmentAnalysis = {
  id: 'e767515c-e805-4654-a844-c2c9e94ee8d8', status: 'completed',
  sourceImageUrl: 'http://127.0.0.1:3000/api/v1/assignment-analyses/id/image',
  createdAt: '2030-08-01T00:00:00.000Z',
  result: {
    title: '課題', subject: null, deadline: null, deadlineCandidates: [],
    submissionMethod: null, description: null, overallConfidence: 'medium',
    fieldConfidence: { title: 'high', subject: 'low', deadline: 'low', submissionMethod: 'low', description: 'low' },
    ambiguousFields: [], duplicateCandidates: []
  }, error: null
}

beforeEach(() => {
  vi.restoreAllMocks()
  state.navigate.mockReset()
  state.mutate.mockReset()
  state.reset.mockReset()
  state.setCurrentAnalysis.mockReset()
  state.setPendingSource.mockReset()
  state.notifyMascotEvent.mockReset().mockResolvedValue(undefined)
  state.delay.mockReset().mockResolvedValue(undefined)
  state.pendingSource = {
    kind: 'image',
    file: new File(['image'], 'assignment.png', { type: 'image/png' }),
    previewUrl: 'blob:test-image'
  }
  Object.defineProperty(window, 'mogulis', {
    configurable: true,
    writable: true,
    value: { notifyMascotEvent: state.notifyMascotEvent } as unknown as Window['mogulis']
  })
})

describe('AnalyzingPage', () => {
  it('stores a successful analysis and navigates to the existing review screen', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000)
    state.mutate.mockResolvedValue(completed)
    render(<AnalyzingPage />)
    expect(screen.getByText('もぐもぐ解析中…')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: '解析中の画像' })).toBeInTheDocument()
    await waitFor(() => expect(state.setCurrentAnalysis).toHaveBeenCalledWith(completed))
    expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
    expect(state.delay).toHaveBeenCalledWith(MIN_ANALYSIS_MS)
    expect(state.notifyMascotEvent).toHaveBeenCalledWith('analyzing-done')

    const storedOrder = state.setCurrentAnalysis.mock.invocationCallOrder.at(-1)!
    const navigateOrder = state.navigate.mock.invocationCallOrder.at(-1)!
    const notificationOrder = state.notifyMascotEvent.mock.invocationCallOrder.at(-1)!
    expect(storedOrder).toBeLessThan(navigateOrder)
    expect(navigateOrder).toBeLessThan(notificationOrder)
  })

  it.each([
    {
      label: 'PDF',
      source: {
        kind: 'pdf' as const,
        file: new File(['%PDF-1.7\n日本語'], '課題.pdf', { type: 'application/pdf' })
      },
      testId: 'pdf-source-preview'
    },
    {
      label: 'text',
      source: { kind: 'text' as const, text: '課題本文\n提出期限：８月８日' },
      testId: 'text-source-preview'
    }
  ])('sends $label through the common mutation and reaches the existing review', async ({ source, testId }) => {
    state.pendingSource = source
    state.mutate.mockResolvedValue(completed)
    render(<AnalyzingPage />)

    expect(screen.getByTestId(testId)).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await waitFor(() => expect(state.mutate).toHaveBeenCalledWith(source))
    expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
  })

  it.each([
    ['image', { kind: 'image' as const, file: new File(['i'], 'a.png', { type: 'image/png' }), previewUrl: 'blob:x' }],
    ['pdf', { kind: 'pdf' as const, file: new File(['%PDF-1.7'], '課題.pdf', { type: 'application/pdf' }) }],
    ['text', { kind: 'text' as const, text: '課題本文' }]
  ])('puts the mascot into its analyzing face before the %s request resolves', async (_label, source) => {
    state.pendingSource = source
    // 解析が終わらない状態にして、「解析中」の通知が完了前に飛んでいることを確かめる
    state.mutate.mockReturnValue(new Promise(() => {}))
    render(<AnalyzingPage />)

    await waitFor(() =>
      expect(state.notifyMascotEvent).toHaveBeenCalledWith('analyzing-started')
    )
    expect(state.notifyMascotEvent).not.toHaveBeenCalledWith('analyzing-done')
    expect(state.notifyMascotEvent).not.toHaveBeenCalledWith('analyzing-failed')
  })

  it('returns to the analyzing face when a failed analysis is retried', async () => {
    state.pendingSource = { kind: 'text', text: '課題本文' }
    state.mutate.mockRejectedValueOnce(new Error('boom'))
    render(<AnalyzingPage />)

    await waitFor(() =>
      expect(state.notifyMascotEvent).toHaveBeenCalledWith('analyzing-failed')
    )
    state.notifyMascotEvent.mockClear()
    state.mutate.mockReturnValue(new Promise(() => {}))

    fireEvent.click(screen.getByRole('button', { name: '同じテキストでもう一度試す' }))

    await waitFor(() =>
      expect(state.notifyMascotEvent).toHaveBeenCalledWith('analyzing-started')
    )
  })

  it('navigates to review when the success notification throws synchronously', async () => {
    state.mutate.mockResolvedValue(completed)
    state.notifyMascotEvent.mockImplementationOnce(() => {
      throw new Error('mascot bridge failed')
    })

    render(<AnalyzingPage />)

    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
    )
    expect(state.setCurrentAnalysis).toHaveBeenCalledWith(completed)
  })

  it('navigates to review when the success notification Promise rejects', async () => {
    state.mutate.mockResolvedValue(completed)
    state.notifyMascotEvent.mockRejectedValueOnce(new Error('mascot IPC rejected'))

    render(<AnalyzingPage />)

    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
    )
    expect(state.setCurrentAnalysis).toHaveBeenCalledWith(completed)
    await Promise.resolve()
  })

  it('navigates to review when the Electron bridge is unavailable', async () => {
    Object.defineProperty(window, 'mogulis', {
      configurable: true,
      writable: true,
      value: undefined
    })
    state.mutate.mockResolvedValue(completed)

    render(<AnalyzingPage />)

    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
    )
    expect(state.setCurrentAnalysis).toHaveBeenCalledWith(completed)
  })

  it('ends loading for API_KEY_NOT_CONFIGURED and offers settings and image-selection actions', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'API_KEY_NOT_CONFIGURED', message: 'Gemini APIキーが設定されていません。'
    }))
    render(<AnalyzingPage />)
    expect(await screen.findByText('APIキーが未設定です')).toBeInTheDocument()
    expect(screen.getByText('Gemini APIキーが設定されていません。')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '設定画面へ移動' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '画像選択へ戻る' })).toBeInTheDocument()
    expect(screen.queryByText('もぐもぐ解析中…')).not.toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('navigates to settings from API_KEY_NOT_CONFIGURED and clears transient analysis state', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'API_KEY_NOT_CONFIGURED', message: 'Gemini APIキーが設定されていません。'
    }))
    render(<AnalyzingPage />)
    fireEvent.click(await screen.findByRole('button', { name: '設定画面へ移動' }))
    expect(state.setCurrentAnalysis).toHaveBeenLastCalledWith(null)
    expect(state.setPendingSource).toHaveBeenCalledWith(null)
    expect(state.navigate).toHaveBeenCalledWith('/settings')
  })

  it('ends loading for ASSIGNMENT_NOT_FOUND and can return to image selection', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'ASSIGNMENT_NOT_FOUND', message: '画像から課題または提出物を確認できませんでした。'
    }))
    render(<AnalyzingPage />)
    expect(await screen.findByText('課題が見つかりません')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '同じ画像でもう一度試す' })).toBeInTheDocument()
    expect(screen.queryByText('もぐもぐ解析中…')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '画像選択へ戻る' }))
    expect(state.setCurrentAnalysis).toHaveBeenLastCalledWith(null)
    expect(state.setPendingSource).toHaveBeenCalledWith(null)
    expect(state.navigate).toHaveBeenCalledWith('/')
  })

  it('shows the analysis error when the failure notification throws synchronously', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'ASSIGNMENT_NOT_FOUND', message: '画像から課題または提出物を確認できませんでした。'
    }))
    state.notifyMascotEvent.mockImplementationOnce(() => {
      throw new Error('mascot bridge failed')
    })

    render(<AnalyzingPage />)

    expect(await screen.findByText('課題が見つかりません')).toBeInTheDocument()
    expect(screen.queryByText('もぐもぐ解析中…')).not.toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('shows the analysis error when the failure notification Promise rejects', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'ASSIGNMENT_NOT_FOUND', message: '画像から課題または提出物を確認できませんでした。'
    }))
    state.notifyMascotEvent.mockRejectedValueOnce(new Error('mascot IPC rejected'))

    render(<AnalyzingPage />)

    expect(await screen.findByText('課題が見つかりません')).toBeInTheDocument()
    expect(screen.queryByText('もぐもぐ解析中…')).not.toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
    await Promise.resolve()
  })

  it.each([
    ['API_KEY_INVALID', 'APIキーを確認してください'],
    ['INVALID_IMAGE', '画像を読み取れません'],
    ['UNSUPPORTED_FILE_TYPE', '対応していないファイル形式です'],
    ['FILE_TOO_LARGE', 'ファイルサイズが大きすぎます'],
    ['AI_RATE_LIMITED', 'AI利用上限に達しました'],
    ['AI_TIMEOUT', 'AI解析がタイムアウトしました'],
    ['AI_SERVICE_UNAVAILABLE', 'AIサービスを利用できません'],
    ['ANALYSIS_RESPONSE_INVALID', '解析結果を確認できません'],
    ['AI_ANALYSIS_FAILED', 'AI解析に失敗しました']
  ] as const)('renders %s safely without navigating to review', async (code, title) => {
    state.mutate.mockRejectedValue(new ApiError({ code, message: '安全なエラーメッセージ' }))
    render(<AnalyzingPage />)
    expect(await screen.findByText(title)).toBeInTheDocument()
    expect(screen.queryByText('もぐもぐ解析中…')).not.toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('clears the error for retry and prevents repeated sends while retry is pending', async () => {
    let resolveRetry!: (analysis: AssignmentAnalysis) => void
    state.mutate
      .mockRejectedValueOnce(new ApiError({
        code: 'ASSIGNMENT_NOT_FOUND', message: '課題を確認できませんでした。'
      }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve }))
    render(<AnalyzingPage />)
    const retryButton = await screen.findByRole('button', { name: '同じ画像でもう一度試す' })

    fireEvent.click(retryButton)
    fireEvent.click(retryButton)
    await waitFor(() => expect(state.mutate).toHaveBeenCalledTimes(2))
    expect(screen.queryByText('課題が見つかりません')).not.toBeInTheDocument()
    expect(screen.getByText('もぐもぐ解析中…')).toBeInTheDocument()

    resolveRetry(completed)
    await waitFor(() =>
      expect(state.navigate).toHaveBeenCalledWith(`/review/${completed.id}`, { replace: true })
    )
  })

  it('does not expose unexpected internal errors', async () => {
    state.mutate.mockRejectedValue(new ApiError({
      code: 'UNKNOWN_ERROR', message: 'C:\\private\\userData\\secret stack'
    }))
    render(<AnalyzingPage />)
    expect(await screen.findByText('不明なエラーが発生しました')).toBeInTheDocument()
    expect(screen.getByText('課題解析に失敗しました。もう一度お試しください。')).toBeInTheDocument()
    expect(screen.queryByText(/private|userData|stack/)).not.toBeInTheDocument()
  })
})
