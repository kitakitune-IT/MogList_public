import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MascotMenu } from './MascotMenu'

describe('MascotMenu', () => {
  it('shows the five operations in the required order and preserves every click event', () => {
    const handlers = {
      onScreenshot: vi.fn(),
      onText: vi.fn(),
      onPdf: vi.fn(),
      onCheckTasks: vi.fn(),
      onMinimize: vi.fn()
    }
    render(<MascotMenu {...handlers} />)

    const buttons = screen.getAllByRole('button')
    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'スクショ',
      'テキスト',
      'PDF',
      'タスク確認',
      'しまう'
    ])

    buttons.forEach((button) => fireEvent.click(button))
    Object.values(handlers).forEach((handler) => expect(handler).toHaveBeenCalledTimes(1))
  })
})
