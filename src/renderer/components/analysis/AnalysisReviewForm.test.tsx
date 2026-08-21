/**
 * このファイルは何をするファイルか:
 * 解析結果確認画面のフォームが、入力に不備がある時にきちんと理由を出し続けるかを
 * 確認するテストです。
 *
 * このファイルの中でやっていること:
 * - 説明が2000文字を超えている時、「登録」を押しても送信されず、
 *   理由がインライン表示とトーストの両方で伝わることを確認する
 * - 親が毎renderで新しい`defaultValues`オブジェクトを渡しても、エラー表示や
 *   手で直した内容が消えないことを確認する
 *   (これが消えていたため「登録ボタンが反応しない」ように見えていた)
 */

import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { AssignmentAnalysis } from '@shared/types/api'
import type { TaskFormValues } from '@renderer/schemas/taskForm'

const state = vi.hoisted(() => ({ showToast: vi.fn(), onSubmit: vi.fn(), onChangeSource: vi.fn() }))

vi.mock('@renderer/components/feedback/ToastProvider', () => ({
  useToast: () => ({ showToast: state.showToast })
}))
vi.mock('./AnalysisSourcePreview', () => ({
  AnalysisSourcePreview: () => <div data-testid="source-preview" />
}))

import { AnalysisReviewForm } from './AnalysisReviewForm'

const analysis = {
  id: '11111111-1111-4111-8111-111111111111',
  status: 'completed',
  sourceImageUrl: 'http://127.0.0.1:3000/api/v1/assignment-analyses/x/source',
  createdAt: '2026-08-01T00:00:00.000Z',
  result: null,
  error: null
} as unknown as AssignmentAnalysis

// 親が毎renderで作り直すのと同じ状況を再現するため、都度新しいオブジェクトを返す
function makeValues(description: string): TaskFormValues {
  return {
    title: 'テスト課題',
    subject: '',
    deadlineDate: '2026-09-01',
    deadlineTime: '23:59',
    submissionMethod: 'LMSへ提出',
    description
  }
}

function renderForm(description: string) {
  const view = render(
    <AnalysisReviewForm
      analysis={analysis}
      source={{ kind: 'text', text: '課題本文' }}
      defaultValues={makeValues(description)}
      isSubmitting={false}
      onSubmit={state.onSubmit}
      onChangeSource={state.onChangeSource}
    />
  )
  // 親の再renderで「中身は同じだが別オブジェクト」の defaultValues を渡し直す
  const rerenderWithNewObject = () =>
    view.rerender(
      <AnalysisReviewForm
        analysis={analysis}
        source={{ kind: 'text', text: '課題本文' }}
        defaultValues={makeValues(description)}
        isSubmitting={false}
        onSubmit={state.onSubmit}
        onChangeSource={state.onChangeSource}
      />
    )
  return { rerenderWithNewObject }
}

beforeEach(() => vi.clearAllMocks())

describe('AnalysisReviewForm validation feedback', () => {
  it('explains why 登録 did nothing when the description exceeds the limit', async () => {
    renderForm('あ'.repeat(2500))

    fireEvent.click(screen.getByRole('button', { name: '登録' }))

    expect(await screen.findByText('説明は2000文字以内で入力してください')).toBeInTheDocument()
    expect(state.onSubmit).not.toHaveBeenCalled()
    // 赤い小さな文字だけだと見落とされるため、トーストでも理由を知らせる
    expect(state.showToast).toHaveBeenCalledWith('説明は2000文字以内で入力してください', 'error')
    // 該当欄に印が付き、画面をそこまでスクロールできる
    expect(document.querySelector('textarea[data-invalid="true"]')).not.toBeNull()
  })

  it('keeps the error visible when the parent re-renders with a new defaultValues object', async () => {
    const { rerenderWithNewObject } = renderForm('あ'.repeat(2500))
    fireEvent.click(screen.getByRole('button', { name: '登録' }))
    await screen.findByText('説明は2000文字以内で入力してください')

    // 以前はここで reset() が走り、エラー表示が即座に消えていた
    rerenderWithNewObject()
    rerenderWithNewObject()

    await waitFor(() =>
      expect(screen.getByText('説明は2000文字以内で入力してください')).toBeInTheDocument()
    )
    expect(document.querySelector('textarea[data-invalid="true"]')).not.toBeNull()
  })

  it('keeps a manual edit when the parent re-renders with a new defaultValues object', async () => {
    const { rerenderWithNewObject } = renderForm('短い説明')
    const title = screen.getByPlaceholderText('例: 第5回レポート')
    fireEvent.change(title, { target: { value: '手で直したタスク名' } })

    rerenderWithNewObject()

    await waitFor(() => expect((title as HTMLInputElement).value).toBe('手で直したタスク名'))
  })

  it('submits normally when every field is within its limit', async () => {
    renderForm('短い説明')

    fireEvent.click(screen.getByRole('button', { name: '登録' }))

    await waitFor(() => expect(state.onSubmit).toHaveBeenCalledTimes(1))
    expect(state.onSubmit.mock.calls[0][0]).toMatchObject({
      title: 'テスト課題',
      description: '短い説明'
    })
    expect(state.showToast).not.toHaveBeenCalled()
  })
})
