import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Task } from '@shared/types/api'

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  deleteMutate: vi.fn(),
  statusMutate: vi.fn(),
  showToast: vi.fn()
}))

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return { ...actual, useNavigate: () => state.navigate }
})

vi.mock('@renderer/hooks/useTaskMutations', () => ({
  useDeleteTask: () => ({ mutate: state.deleteMutate }),
  useUpdateTaskStatus: () => ({ mutate: state.statusMutate, isPending: false })
}))

vi.mock('@renderer/components/feedback/ToastProvider', () => ({
  useToast: () => ({ showToast: state.showToast })
}))

import { TaskCard } from './TaskCard'

const task: Task = {
  id: '11111111-1111-4111-8111-111111111111',
  title: 'ネットワーク課題',
  subject: 'nt22',
  deadline: '2030-08-08T23:59:00+09:00',
  submissionMethod: 'LMSへ提出',
  description: '短い説明',
  status: 'incomplete',
  sourceImageUrl: 'file:///C:/Users/private/internal-name.png',
  sourceImageName: 'assignment.png',
  analysisId: null,
  confidence: null,
  calendarSync: null,
  createdAt: '2030-08-01T00:00:00.000Z',
  updatedAt: '2030-08-01T00:00:00.000Z'
}

beforeEach(() => {
  vi.clearAllMocks()
})

function renderCard(value: Task = task) {
  return render(
    <MemoryRouter>
      <TaskCard task={value} />
    </MemoryRouter>
  )
}

function mockOverflow(element: HTMLElement, state: { overflowing: boolean }): void {
  Object.defineProperties(element, {
    scrollHeight: { configurable: true, get: () => (state.overflowing ? 60 : 20) },
    clientHeight: { configurable: true, get: () => 20 },
    scrollWidth: { configurable: true, get: () => 100 },
    clientWidth: { configurable: true, get: () => 100 }
  })
}

describe('TaskCard labels and expansion', () => {
  it('shows compact labels, the existing deadline format, and no expander for short content', () => {
    renderCard()

    expect(screen.getByText('科目:')).toBeInTheDocument()
    expect(screen.getByText('nt22')).toBeInTheDocument()
    expect(screen.getByText('提出方法:')).toBeInTheDocument()
    expect(screen.getByText('LMSへ提出')).toBeInTheDocument()
    expect(screen.getByText('期限:')).toBeInTheDocument()
    expect(screen.getByText('08/08 23:59')).toBeInTheDocument()
    expect(screen.getByText('解析元:')).toBeInTheDocument()
    expect(screen.getByText('assignment.png')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '内容をすべて表示' })).not.toBeInTheDocument()
    expect(document.body.textContent).not.toContain(task.sourceImageUrl)
  })

  it('omits absent optional rows while keeping the existing missing-image label', () => {
    renderCard({
      ...task,
      subject: null,
      submissionMethod: null,
      description: null,
      sourceImageName: null
    })

    expect(screen.queryByText('科目:')).not.toBeInTheDocument()
    expect(screen.queryByText('提出方法:')).not.toBeInTheDocument()
    expect(screen.queryByText('内容:')).not.toBeInTheDocument()
    expect(screen.getByText('解析元:')).toBeInTheDocument()
    expect(screen.getByText('該当なし')).toBeInTheDocument()
  })

  it('truncates a long source image name and exposes the full name through title', () => {
    const longName = 'とても長い元画像ファイル名でカード幅を超える課題スクリーンショット.png'
    renderCard({ ...task, sourceImageName: longName })

    const imageName = screen.getByText(longName)
    expect(imageName).toHaveClass('truncate')
    expect(imageName).toHaveAttribute('title', longName)
  })

  it('shows expansion only after measured overflow and toggles the full content accessibly', async () => {
    renderCard({ ...task, description: '長い説明文'.repeat(20) })
    const description = screen.getByText('長い説明文'.repeat(20))
    const overflow = { overflowing: true }
    mockOverflow(description, overflow)

    fireEvent(window, new Event('resize'))
    const expandButton = await screen.findByRole('button', { name: '内容をすべて表示' })
    expect(expandButton).toHaveAttribute('aria-expanded', 'false')
    expect(expandButton).toHaveAttribute('aria-controls', `task-card-content-${task.id}`)
    expect(description).toHaveClass('line-clamp-2')

    fireEvent.click(expandButton)
    const collapseButton = screen.getByRole('button', { name: '内容を折りたたむ' })
    expect(collapseButton).toHaveAttribute('aria-expanded', 'true')
    expect(description).not.toHaveClass('line-clamp-2')

    fireEvent.click(collapseButton)
    expect(screen.getByRole('button', { name: '内容をすべて表示' })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it('labels the expander in words, not just a chevron, and reveals the full description', async () => {
    const longDescription = '全文表示の確認用の長い説明'.repeat(20)
    renderCard({ ...task, description: longDescription })
    const description = screen.getByText(longDescription)
    mockOverflow(description, { overflowing: true })
    fireEvent(window, new Event('resize'))

    const expandButton = await screen.findByRole('button', { name: '内容をすべて表示' })
    expect(expandButton).toHaveTextContent('全文を表示')
    expect(description).toHaveClass('line-clamp-2')

    fireEvent.click(expandButton)
    const collapseButton = screen.getByRole('button', { name: '内容を折りたたむ' })
    expect(collapseButton).toHaveTextContent('折りたたむ')
    // 折りたたみを解除したら、省略なしで全文が読める
    expect(description).not.toHaveClass('line-clamp-2')
    expect(description).toHaveClass('whitespace-pre-wrap')
    expect(description).toHaveTextContent(longDescription)
  })

  it('still shows the expander when overflow is only measurable after the first layout pass', async () => {
    // 初回の同期計測ではまだはみ出しが確定しておらず、次のフレームで確定する場合。
    // line-clamp済みの要素はボックスサイズが変わらずResizeObserverが再発火しないため、
    // ここを取りこぼすと折りたたみボタンが永久に出てこなくなる
    const longDescription = '遅れて確定する長い説明'.repeat(20)
    renderCard({ ...task, description: longDescription })
    const description = screen.getByText(longDescription)

    expect(screen.queryByRole('button', { name: '内容をすべて表示' })).not.toBeInTheDocument()
    mockOverflow(description, { overflowing: true })

    // resizeイベントを発火させず、フレーム経過による再計測だけで出ることを確認する
    expect(await screen.findByRole('button', { name: '内容をすべて表示' })).toBeInTheDocument()
  })

  it('closes and removes expansion when updated content no longer overflows', async () => {
    const longDescription = '更新前の長い説明'.repeat(20)
    const view = renderCard({ ...task, description: longDescription })
    const description = screen.getByText(longDescription)
    const overflow = { overflowing: true }
    mockOverflow(description, overflow)
    fireEvent(window, new Event('resize'))
    fireEvent.click(await screen.findByRole('button', { name: '内容をすべて表示' }))

    overflow.overflowing = false
    view.rerender(
      <MemoryRouter>
        <TaskCard task={{ ...task, description: '更新後は短い' }} />
      </MemoryRouter>
    )
    fireEvent(window, new Event('resize'))

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /内容を/ })).not.toBeInTheDocument()
    )
  })

  it('keeps expansion state independent for each task', async () => {
    const secondTask = {
      ...task,
      id: '22222222-2222-4222-8222-222222222222',
      description: '二件目の長い説明'.repeat(20)
    }
    render(
      <MemoryRouter>
        <TaskCard task={{ ...task, description: '一件目の長い説明'.repeat(20) }} />
        <TaskCard task={secondTask} />
      </MemoryRouter>
    )
    const descriptions = [
      screen.getByText('一件目の長い説明'.repeat(20)),
      screen.getByText('二件目の長い説明'.repeat(20))
    ]
    descriptions.forEach((element) => mockOverflow(element, { overflowing: true }))
    fireEvent(window, new Event('resize'))

    const buttons = await screen.findAllByRole('button', { name: '内容をすべて表示' })
    fireEvent.click(buttons[0])
    expect(screen.getByRole('button', { name: '内容を折りたたむ' })).toHaveAttribute(
      'aria-controls',
      `task-card-content-${task.id}`
    )
    expect(screen.getByRole('button', { name: '内容をすべて表示' })).toHaveAttribute(
      'aria-controls',
      `task-card-content-${secondTask.id}`
    )
  })

  it.each([
    ['completed', { status: 'completed' as const }],
    ['overdue', { status: 'incomplete' as const, deadline: '2000-01-01T00:00:00.000Z' }]
  ])('uses the same expansion behavior for %s cards', async (_label, overrides) => {
    const description = `${_label}画面の長い説明`.repeat(20)
    renderCard({ ...task, ...overrides, description })
    const content = screen.getByText(description)
    mockOverflow(content, { overflowing: true })

    fireEvent(window, new Event('resize'))

    expect(await screen.findByRole('button', { name: '内容をすべて表示' })).toBeInTheDocument()
  })

  it('does not let expansion interfere with status, edit, or delete controls', async () => {
    const longDescription = '操作確認用の長い説明'.repeat(20)
    renderCard({ ...task, description: longDescription })
    const description = screen.getByText(longDescription)
    mockOverflow(description, { overflowing: true })
    fireEvent(window, new Event('resize'))

    fireEvent.click(await screen.findByRole('button', { name: '内容をすべて表示' }))
    expect(state.statusMutate).not.toHaveBeenCalled()
    expect(state.navigate).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: '完了にする' }))
    expect(state.statusMutate).toHaveBeenCalledWith(
      { taskId: task.id, status: 'completed' },
      expect.any(Object)
    )
    fireEvent.click(screen.getByRole('button', { name: '編集' }))
    expect(state.navigate).toHaveBeenCalledWith(`/tasks/${task.id}`)
    fireEvent.click(screen.getByRole('button', { name: '削除' }))
    expect(screen.getByText('タスクを削除しますか？')).toBeInTheDocument()
  })
})
