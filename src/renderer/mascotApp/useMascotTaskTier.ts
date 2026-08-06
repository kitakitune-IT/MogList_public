/**
 * このファイルは何をするファイルか:
 * マスコットウィンドウが、現在の未完了タスク数・期限切れタスクの有無を取得し、
 * Frame33のデザインで定義された4段階の「タスク状況(tier)」を判定するフックです。
 *
 * このファイルの中でやっていること:
 * - マスコットウィンドウは独立したReactアプリで、TanStack Query(useTasks)を
 *   使っていないため、Electron内蔵のローカルバックエンドへ直接fetchする
 * - 30秒ごと、およびマウント時に、未完了タスクの総数と期限切れタスクの総数を取得する
 *   (`GET /tasks?filter=...&pageSize=1` のtotalフィールドだけを使うので軽量)
 * - 判定優先順位: 期限切れが1件でもあれば`overdue`。無ければタスク数で
 *   `task0`(0件) / `task1to3`(1〜3件) / `task4plus`(4件以上) を返す
 * - 取得に失敗した場合は`task0`にフォールバックする(通信できないだけで機能を止めない)
 */

import { useEffect, useState } from 'react'
import { DEFAULT_API_BASE_URL } from '@shared/constants'

export type MascotTaskTier = 'task0' | 'task1to3' | 'task4plus' | 'overdue'

const POLL_INTERVAL_MS = 30_000

async function fetchTotal(filter: string): Promise<number> {
  const response = await fetch(`${DEFAULT_API_BASE_URL}/tasks?filter=${filter}&pageSize=1`)
  if (!response.ok) throw new Error(`Failed to fetch task count (${response.status})`)
  const data = (await response.json()) as { total: number }
  return data.total
}

function tierFromCounts(incompleteCount: number, overdueCount: number): MascotTaskTier {
  if (overdueCount > 0) return 'overdue'
  if (incompleteCount === 0) return 'task0'
  if (incompleteCount <= 3) return 'task1to3'
  return 'task4plus'
}

export function useMascotTaskTier(): MascotTaskTier {
  const [tier, setTier] = useState<MascotTaskTier>('task0')

  useEffect(() => {
    let cancelled = false

    const refresh = async (): Promise<void> => {
      try {
        const [incompleteCount, overdueCount] = await Promise.all([
          fetchTotal('incomplete'),
          fetchTotal('overdue')
        ])
        if (!cancelled) setTier(tierFromCounts(incompleteCount, overdueCount))
      } catch {
        // 通信できない場合は表情の更新を諦め、直前の状態のままにする
      }
    }

    void refresh()
    const interval = setInterval(() => void refresh(), POLL_INTERVAL_MS)
    return () => {
      cancelled = true
      clearInterval(interval)
    }
  }, [])

  return tier
}
