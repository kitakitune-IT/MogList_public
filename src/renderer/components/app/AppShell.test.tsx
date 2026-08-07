import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { StorageRecoveryNotice } from '@shared/types/api'

const state = vi.hoisted(() => ({
  healthData: undefined as { storageRecoveries: StorageRecoveryNotice[] } | undefined
}))

vi.mock('@renderer/hooks/useHealth', () => ({
  useHealth: () => ({ data: state.healthData })
}))

vi.mock('./Sidebar', () => ({ Sidebar: () => <nav aria-label="サイドバー" /> }))

import { AppShell } from './AppShell'

const tasksRecovery: StorageRecoveryNotice = {
  dataType: 'tasks',
  recovered: true,
  recoveredAt: '2030-08-07T12:00:00.000Z',
  recoveryDataAvailable: true
}

beforeEach(() => {
  state.healthData = undefined
  window.sessionStorage.clear()
})

describe('AppShell storage recovery notice', () => {
  it('does not show a warning during normal startup or for another data type', () => {
    const { rerender } = render(<AppShell>通常画面</AppShell>)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    state.healthData = {
      storageRecoveries: [{ ...tasksRecovery, dataType: 'analyses' }]
    }
    rerender(<AppShell>通常画面</AppShell>)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('shows only safe task recovery information without blocking normal operations', () => {
    const onClick = vi.fn()
    state.healthData = { storageRecoveries: [tasksRecovery] }
    render(
      <AppShell>
        <button type="button" onClick={onClick}>通常操作</button>
      </AppShell>
    )

    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('一部のタスクデータを読み込めませんでした')).toBeInTheDocument()
    expect(screen.getByText(/退避したデータは削除されていません/)).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('C:\\Users\\')
    expect(document.body.textContent).not.toContain('ZodError')
    expect(document.body.textContent).not.toContain('stack')

    fireEvent.click(screen.getByRole('button', { name: '通常操作' }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('stays dismissed for the rest of the renderer session', () => {
    state.healthData = { storageRecoveries: [tasksRecovery] }
    const firstRender = render(<AppShell>一覧</AppShell>)

    fireEvent.click(screen.getByRole('button', { name: '復旧のお知らせを閉じる' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    firstRender.unmount()

    render(<AppShell>再表示</AppShell>)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('keeps rendering the application when health data is unavailable', () => {
    state.healthData = undefined
    render(<AppShell>ヘルス取得失敗後も表示</AppShell>)

    expect(screen.getByText('ヘルス取得失敗後も表示')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
