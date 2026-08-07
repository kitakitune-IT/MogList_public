import { AlertTriangle, X } from 'lucide-react'
import { useState } from 'react'
import type { StorageRecoveryNotice } from '@shared/types/api'

const DISMISSED_SESSION_KEY = 'mogulis.tasks-recovery-notice-dismissed'

export function TaskRecoveryBanner({
  recoveries
}: {
  recoveries: readonly StorageRecoveryNotice[]
}): JSX.Element | null {
  const [dismissed, setDismissed] = useState(readDismissedState)
  const tasksWereRecovered = recoveries.some(
    (notice) => notice.dataType === 'tasks' && notice.recovered
  )

  if (!tasksWereRecovered || dismissed) return null

  const dismiss = (): void => {
    setDismissed(true)
    try {
      window.sessionStorage.setItem(DISMISSED_SESSION_KEY, 'true')
    } catch {
      // The in-memory state still prevents repeat display in the mounted shell.
    }
  }

  return (
    <section
      role="status"
      aria-live="polite"
      className="mb-5 flex items-start gap-3 rounded-2xl border border-warning/50 bg-warning/10 px-4 py-3 text-text-base shadow-sm"
    >
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-semibold">一部のタスクデータを読み込めませんでした</h2>
        <p className="mt-1 text-xs leading-relaxed text-muted">
          読み込めなかったデータは安全な場所へ退避し、空のタスク一覧で起動しました。退避したデータは削除されていません。
        </p>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="復旧のお知らせを閉じる"
        className="shrink-0 rounded-lg p-1 text-muted transition hover:bg-warning/20 hover:text-text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </section>
  )
}

function readDismissedState(): boolean {
  try {
    return window.sessionStorage.getItem(DISMISSED_SESSION_KEY) === 'true'
  } catch {
    return false
  }
}
