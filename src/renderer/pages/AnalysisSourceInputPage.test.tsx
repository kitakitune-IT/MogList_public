import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({ navigate: vi.fn(), setPendingSource: vi.fn() }))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => state.navigate }
})

vi.mock('@renderer/stores/pendingAnalysisSourceStore', () => ({
  usePendingAnalysisSourceStore: (selector: (value: { setPendingSource: typeof state.setPendingSource }) => unknown) =>
    selector({ setPendingSource: state.setPendingSource })
}))

import { AnalysisSourceInputPage, MAX_ANALYSIS_TEXT_LENGTH, takeSelectedFile } from './AnalysisSourceInputPage'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AnalysisSourceInputPage text input', () => {
  it('focuses the textarea and preserves Japanese, full-width text, and newlines', () => {
    render(<AnalysisSourceInputPage kind="text" />)
    const textarea = screen.getByRole('textbox', { name: '課題本文' })
    expect(textarea).toHaveFocus()
    expect(screen.getByRole('button', { name: '解析開始' })).toBeDisabled()

    const text = '情報セキュリティ演習\n提出期限：８月８日 ２３：５９'
    fireEvent.change(textarea, { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: '解析開始' }))
    expect(state.setPendingSource).toHaveBeenLastCalledWith({ kind: 'text', text })
    expect(state.navigate).toHaveBeenCalledWith('/analyzing')
  })

  it('does not submit empty, whitespace-only, or oversized text', () => {
    render(<AnalysisSourceInputPage kind="text" />)
    const textarea = screen.getByRole('textbox', { name: '課題本文' })
    const submit = screen.getByRole('button', { name: '解析開始' })
    fireEvent.change(textarea, { target: { value: ' \n　' } })
    expect(submit).toBeDisabled()
    fireEvent.change(textarea, { target: { value: 'あ'.repeat(MAX_ANALYSIS_TEXT_LENGTH + 1) } })
    expect(submit).toBeDisabled()
    expect(screen.getByText('100,000文字以内で入力してください。')).toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('cancels without retaining a source or starting analysis', () => {
    render(<AnalysisSourceInputPage kind="text" />)
    fireEvent.change(screen.getByRole('textbox', { name: '課題本文' }), { target: { value: '課題本文' } })
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(state.setPendingSource).toHaveBeenLastCalledWith(null)
    expect(state.navigate).toHaveBeenCalledWith('/tasks')
    expect(state.navigate).not.toHaveBeenCalledWith('/analyzing')
  })
})

describe('AnalysisSourceInputPage PDF input', () => {
  it('copies the selected File before clearing the native live FileList', () => {
    const file = new File(['%PDF-1.7'], '課題.pdf', { type: 'application/pdf' })
    let selectedFiles = [file]
    const input = {
      get files() {
        const current = selectedFiles
        return {
          0: current[0],
          length: current.length,
          item: (index: number) => current[index] ?? null
        } as unknown as FileList
      },
      get value() {
        return selectedFiles.length > 0 ? 'C:\\fakepath\\課題.pdf' : ''
      },
      set value(value: string) {
        if (value === '') selectedFiles = []
      }
    } as HTMLInputElement

    expect(takeSelectedFile(input)).toEqual({ file, count: 1 })
    expect(input.files).toHaveLength(0)
  })

  it('selects exactly one application/pdf and starts the common analysis route', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    const input = screen.getByLabelText('解析するPDF') as HTMLInputElement
    expect(input.accept).toBe('.pdf,application/pdf')
    expect(input.multiple).toBe(false)
    const file = new File(['%PDF-1.7\n日本語'], '課題.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(state.setPendingSource).toHaveBeenLastCalledWith({ kind: 'pdf', file })
    expect(state.navigate).toHaveBeenCalledWith('/analyzing')
  })

  it('does nothing when the picker is cancelled', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    const input = screen.getByLabelText('解析するPDF')
    fireEvent.change(input, { target: { files: [] } })
    expect(state.setPendingSource).toHaveBeenCalledTimes(1)
    expect(state.setPendingSource).toHaveBeenNthCalledWith(1, null)
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('allows selecting the same PDF again because the input value is cleared', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    const input = screen.getByLabelText('解析するPDF') as HTMLInputElement
    const file = new File(['%PDF-1.7'], 'same.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [file] } })
    fireEvent.change(input, { target: { files: [file] } })
    expect(state.setPendingSource).toHaveBeenCalledWith({ kind: 'pdf', file })
    expect(state.navigate).toHaveBeenCalledTimes(2)
    expect(input.value).toBe('')
  })

  it('normalizes a .pdf file whose MIME is empty', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    const input = screen.getByLabelText('解析するPDF')
    const file = new File(['%PDF-1.7'], '課題.pdf', { type: '' })
    fireEvent.change(input, { target: { files: [file] } })
    expect(state.setPendingSource).toHaveBeenLastCalledWith({
      kind: 'pdf',
      file: expect.objectContaining({ name: '課題.pdf', type: 'application/pdf' })
    })
    expect(state.navigate).toHaveBeenCalledWith('/analyzing')
  })

  it('rejects non-PDF and multiple selections before analysis', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    const input = screen.getByLabelText('解析するPDF')
    const disguisedText = new File(['not pdf'], 'disguised.pdf', { type: 'text/plain' })
    fireEvent.change(input, { target: { files: [disguisedText] } })
    expect(screen.getByText('PDF形式のファイルを選択してください。')).toBeInTheDocument()

    const one = new File(['%PDF-'], 'one.pdf', { type: 'application/pdf' })
    const two = new File(['%PDF-'], 'two.pdf', { type: 'application/pdf' })
    fireEvent.change(input, { target: { files: [one, two] } })
    expect(screen.getByText('PDFは1件だけ選択してください。')).toBeInTheDocument()
    expect(state.navigate).not.toHaveBeenCalled()
  })

  it('cancels without starting analysis', () => {
    render(<AnalysisSourceInputPage kind="pdf" />)
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }))
    expect(state.setPendingSource).toHaveBeenLastCalledWith(null)
    expect(state.navigate).toHaveBeenCalledWith('/tasks')
    expect(state.navigate).not.toHaveBeenCalledWith('/analyzing')
  })
})
