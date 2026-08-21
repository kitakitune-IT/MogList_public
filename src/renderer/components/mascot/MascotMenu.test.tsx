import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MascotMenu } from './MascotMenu'

describe('MascotMenu', () => {
  it('shows the six operations in the required order and preserves every click event', () => {
    const handlers = {
      onScreenshot: vi.fn(),
      onText: vi.fn(),
      onPdf: vi.fn(),
      onCheckTasks: vi.fn(),
      onToggleChatter: vi.fn(),
      onMinimize: vi.fn()
    }
    render(<MascotMenu {...handlers} chatterEnabled />)

    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'スクショ',
      'テキスト',
      'PDF',
      'タスク確認',
      'おしゃべり停止',
      'しまう'
    ])

    buttons.forEach((button) => fireEvent.click(button))
    Object.values(handlers).forEach((handler) => expect(handler).toHaveBeenCalledTimes(1))
  })

  it('shows the action that the chatter toggle will perform and updates it after toggling', () => {
    const handlers = {
      onScreenshot: vi.fn(),
      onText: vi.fn(),
      onPdf: vi.fn(),
      onCheckTasks: vi.fn(),
      onToggleChatter: vi.fn(),
      onMinimize: vi.fn()
    }
    const { rerender } = render(<MascotMenu {...handlers} chatterEnabled />)

    fireEvent.click(screen.getByRole('button', { name: 'おしゃべり停止' }))
    expect(handlers.onToggleChatter).toHaveBeenCalledTimes(1)

    rerender(<MascotMenu {...handlers} chatterEnabled={false} />)
    expect(screen.getByRole('button', { name: 'おしゃべり再開' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'しまう' })).toBeInTheDocument()
  })
})
