import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignmentAnalysis, Task } from '@shared/types/api'
import type { PendingAnalysisSource } from '@renderer/stores/pendingAnalysisSourceStore'

const state = vi.hoisted(() => ({
  analysisId: 'analysis-id',
  navigate: vi.fn(),
  showToast: vi.fn(),
  mutate: vi.fn(),
  isPending: false,
  setCurrentAnalysis: vi.fn(),
  setPendingSource: vi.fn(),
  notifyMascotEvent: vi.fn(),
  currentAnalysis: null as AssignmentAnalysis | null,
  pendingSource: null as PendingAnalysisSource | null
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => state.navigate,
    useParams: () => ({ analysisId: state.analysisId })
  }
})

vi.mock('@renderer/components/feedback/ToastProvider', () => ({
  useToast: () => ({ showToast: state.showToast })
}))

vi.mock('@renderer/hooks/useTaskMutations', () => ({
  useCreateTask: () => ({ mutate: state.mutate, isPending: state.isPending })
}))

vi.mock('@renderer/stores/analysisStore', () => ({
  useAnalysisStore: (selector: (value: {
    currentAnalysis: typeof state.currentAnalysis
    setCurrentAnalysis: typeof state.setCurrentAnalysis
  }) => unknown) => selector({
    currentAnalysis: state.currentAnalysis,
    setCurrentAnalysis: state.setCurrentAnalysis
  })
}))

vi.mock('@renderer/stores/pendingAnalysisSourceStore', () => ({
  usePendingAnalysisSourceStore: (selector: (value: {
    pendingSource: typeof state.pendingSource
    setPendingSource: typeof state.setPendingSource
  }) => unknown) => selector({
    pendingSource: state.pendingSource,
    setPendingSource: state.setPendingSource
  })
}))

vi.mock('@renderer/lib/notifyMascotEventSafely', () => ({
  notifyMascotEventSafely: state.notifyMascotEvent
}))

vi.mock('@renderer/components/analysis/AnalysisReviewForm', () => ({
  AnalysisReviewForm: ({ source, isSubmitting, onSubmit, onChangeSource }: {
    source: PendingAnalysisSource
    isSubmitting: boolean
    onSubmit: (values: {
      title: string
      deadlineDate: string
      deadlineTime: string
      submissionMethod: string
      description: string
    }) => void
    onChangeSource: () => void
  }) => (
    <div data-testid={`review-${source.kind}`}>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={() => onSubmit({
          title: '暗号方式レポート',
          deadlineDate: '2026-08-08',
          deadlineTime: '23:59',
          submissionMethod: 'LMS',
          description: '方式の違いを説明する'
        })}
      >
        登録
      </button>
      <button type="button" onClick={onChangeSource}>入力変更</button>
    </div>
  )
}))

import { AnalysisReview } from './AnalysisReview'

const analysis: AssignmentAnalysis = {
  id: state.analysisId,
  status: 'completed',
  sourceImageUrl: 'http://127.0.0.1:3000/api/v1/assignment-analyses/analysis-id/source',
  createdAt: '2026-08-07T08:00:00.000Z',
  result: {
    title: '暗号方式レポート',
    subject: '情報セキュリティ演習',
    deadline: '2026-08-08T23:59:00+09:00',
    deadlineCandidates: [],
    submissionMethod: 'LMS',
    description: '方式の違いを説明する',
    overallConfidence: 'high',
    fieldConfidence: {
      title: 'high', subject: 'high', deadline: 'high', submissionMethod: 'high', description: 'high'
    },
    ambiguousFields: [],
    duplicateCandidates: []
  },
  error: null
}

beforeEach(() => {
  vi.clearAllMocks()
  state.currentAnalysis = analysis
  state.pendingSource = null
  state.isPending = false
})

describe('AnalysisReview shared registration flow', () => {
  it.each([
    {
      label: 'image',
      source: {
        kind: 'image' as const,
        file: new File(['image'], 'capture.png', { type: 'image/png' }),
        previewUrl: 'blob:capture'
      },
      sourceName: 'capture.png'
    },
    {
      label: 'PDF',
      source: {
        kind: 'pdf' as const,
        file: new File(['%PDF-'], '課題.pdf', { type: 'application/pdf' })
      },
      sourceName: '課題.pdf'
    },
    {
      label: 'text',
      source: { kind: 'text' as const, text: '課題本文' },
      sourceName: undefined
    }
  ])('registers $label through the existing create-task mutation', ({ source, sourceName }) => {
    state.pendingSource = source
    render(<AnalysisReview />)
    expect(screen.getByTestId(`review-${source.kind}`)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '登録' }))

    expect(state.mutate).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '暗号方式レポート',
        sourceImageUrl: analysis.sourceImageUrl,
        sourceImageName: sourceName,
        analysisId: analysis.id
      }),
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) })
    )
  })

  it.each([
    ['image', {
      kind: 'image' as const,
      file: new File(['image'], 'capture.png', { type: 'image/png' }),
      previewUrl: 'blob:capture'
    }, '/tasks'],
    ['pdf', {
      kind: 'pdf' as const,
      file: new File(['%PDF-'], '課題.pdf', { type: 'application/pdf' })
    }, '/analyze/pdf'],
    ['text', { kind: 'text' as const, text: '課題本文' }, '/analyze/text']
  ])('clears %s before returning to its input route', (_label, source, destination) => {
    state.pendingSource = source
    render(<AnalysisReview />)
    fireEvent.click(screen.getByRole('button', { name: '入力変更' }))
    expect(state.setCurrentAnalysis).toHaveBeenCalledWith(null)
    expect(state.setPendingSource).toHaveBeenCalledWith(null)
    expect(state.navigate).toHaveBeenCalledWith(destination)
    expect(state.notifyMascotEvent).toHaveBeenCalledWith('review-cancelled')
  })

  it.each([
    ['image', {
      kind: 'image' as const,
      file: new File(['image'], 'capture.png', { type: 'image/png' }),
      previewUrl: 'blob:capture'
    }],
    ['pdf', {
      kind: 'pdf' as const,
      file: new File(['%PDF-'], '課題.pdf', { type: 'application/pdf' })
    }],
    ['text', { kind: 'text' as const, text: '課題本文' }]
  ])('navigates saved %s analysis to the task list before cleanup', (_label, source) => {
    state.pendingSource = source
    const { unmount } = render(<AnalysisReview />)
    fireEvent.click(screen.getByRole('button', { name: '登録' }))
    const options = state.mutate.mock.calls[0][1] as { onSuccess: (task: Task) => void }
    const task = { id: 'task-id', title: '暗号方式レポート' } as Task
    act(() => options.onSuccess(task))

    expect(state.navigate).toHaveBeenCalledWith('/tasks', { replace: true })
    expect(screen.queryByText('解析結果が見つかりません')).not.toBeInTheDocument()
    expect(state.setCurrentAnalysis).not.toHaveBeenCalled()
    expect(state.setPendingSource).not.toHaveBeenCalled()

    unmount()
    expect(state.setCurrentAnalysis).toHaveBeenCalledWith(null)
    expect(state.setPendingSource).toHaveBeenCalledWith(null)
    expect(state.notifyMascotEvent).toHaveBeenCalledWith('task-registered')
  })

  it('keeps the review and source after failure, then allows retry', () => {
    const source = { kind: 'text' as const, text: '課題本文' }
    state.pendingSource = source
    render(<AnalysisReview />)
    const register = screen.getByRole('button', { name: '登録' })
    fireEvent.click(register)
    const options = state.mutate.mock.calls[0][1] as { onError: () => void }
    act(() => options.onError())

    expect(state.navigate).not.toHaveBeenCalled()
    expect(state.setCurrentAnalysis).not.toHaveBeenCalled()
    expect(state.setPendingSource).not.toHaveBeenCalled()
    expect(state.currentAnalysis).toBe(analysis)
    expect(state.pendingSource).toBe(source)
    expect(screen.getByTestId('review-text')).toBeInTheDocument()
    expect(state.showToast).toHaveBeenCalledWith(
      '課題の登録に失敗しました。もう一度お試しください。',
      'error'
    )

    fireEvent.click(register)
    expect(state.mutate).toHaveBeenCalledTimes(2)
  })

  it('does not start a second create mutation from repeated save clicks', () => {
    state.pendingSource = { kind: 'text', text: '課題本文' }
    render(<AnalysisReview />)
    const register = screen.getByRole('button', { name: '登録' })
    fireEvent.click(register)
    fireEvent.click(register)
    expect(state.mutate).toHaveBeenCalledTimes(1)
  })

  it('keeps the direct-review fallback when analysis state is missing', () => {
    state.currentAnalysis = null
    state.pendingSource = null
    render(<AnalysisReview />)
    expect(screen.getByText('解析結果が見つかりません')).toBeInTheDocument()
    expect(
      screen.getByText('この解析結果は保持されていません。もう一度解析する資料を選択してください。')
    ).toBeInTheDocument()
  })
})
