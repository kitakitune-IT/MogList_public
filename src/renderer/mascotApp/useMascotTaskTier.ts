/**
 * このファイルは何をするファイルか:
 * マスコットウィンドウが、現在の未完了タスク数・期限切れタスクの有無を取得し、
 * Frame33のデザインで定義された4段階の「タスク状況(tier)」を判定するフックです。
 *
 * このファイルの中でやっていること:
 * - マスコットウィンドウは独立したReactアプリで、TanStack Query(useTasks)を
 *   使っていないため、Electron内蔵のローカルバックエンドへ直接fetchする
 * - 固定間隔のポーリングはせず、マウント時に1回だけ取得し、以後は
 *   `window.mogulis.onDataChanged`(課題データが変更された直後にmainプロセスから
 *   push される通知)を受けた時だけ再取得する
 * - 判定優先順位: 締切まで24時間を切った(=期限切れも含む)タスクが1件でもあれば`overdue`。
 *   無ければタスク数で`task0`(0件) / `task1to3`(1〜3件) / `task4plus`(4件以上) を返す
 * - 「あと24時間で期限切れになる」瞬間だけは通信ではなく時計の問題なので、直近タスクの
 *   締切から24時間前の時刻へ向けて`setTimeout`を1本だけ張り、その時刻になったら
 *   再判定する(固定間隔のポーリングではなく、必要な瞬間だけ起きる一回限りの予約)
 * - 取得に失敗した場合は`task0`にフォールバックする(通信できないだけで機能を止めない)
 * - tierが変わるたびに、もぐたウィンドウ自体の大きさをtierに応じて変える
 */

import { useEffect, useState } from 'react'
import { DEFAULT_API_BASE_URL, type MascotTaskTier } from '@shared/constants'

export type { MascotTaskTier }

async function fetchTotal(filter: string): Promise<number> {
  const response = await fetch(`${DEFAULT_API_BASE_URL}/tasks?filter=${filter}&pageSize=1`)
  if (!response.ok) throw new Error(`Failed to fetch task count (${response.status})`)
  const data = (await response.json()) as { total: number }
  return data.total
}

/** 締切が最も近い未完了タスクの締切(ISO文字列)を1件取得する。無ければnull */
async function fetchNearestIncompleteDeadline(): Promise<string | null> {
  const response = await fetch(
    `${DEFAULT_API_BASE_URL}/tasks?filter=incomplete&sort=deadlineAsc&pageSize=1`
  )
  if (!response.ok) throw new Error(`Failed to fetch nearest deadline (${response.status})`)
  const data = (await response.json()) as { tasks: { deadline: string }[] }
  return data.tasks[0]?.deadline ?? null
}

function tierFromCounts(incompleteCount: number, dueSoonCount: number): MascotTaskTier {
  if (dueSoonCount > 0) return 'overdue'
  if (incompleteCount === 0) return 'task0'
  if (incompleteCount <= 3) return 'task1to3'
  return 'task4plus'
}

export function useMascotTaskTier(): MascotTaskTier {
  const [tier, setTier] = useState<MascotTaskTier>('task0')

  useEffect(() => {
    let cancelled = false
    // 「24時間前」を跨ぐ瞬間だけ再判定するための一回限りのタイマー
    let deadlineCrossingTimer: ReturnType<typeof setTimeout> | undefined

    const scheduleDeadlineCrossing = (nearestDeadlineIso: string | null): void => {
      clearTimeout(deadlineCrossingTimer)
      if (!nearestDeadlineIso) return
      const msUntilDueSoon = new Date(nearestDeadlineIso).getTime() - 24 * 60 * 60 * 1000 - Date.now()
      // 既に24時間前を過ぎている(=もう`overdue`扱いのはず)、または遠すぎる場合は予約しない
      if (msUntilDueSoon <= 0 || msUntilDueSoon > 2_147_000_000) return
      deadlineCrossingTimer = setTimeout(() => void refresh(), msUntilDueSoon)
    }

    const refresh = async (): Promise<void> => {
      try {
        const [incompleteCount, dueSoonCount, nearestDeadline] = await Promise.all([
          fetchTotal('incomplete'),
          fetchTotal('dueSoon'),
          fetchNearestIncompleteDeadline()
        ])
        if (cancelled) return
        setTier(tierFromCounts(incompleteCount, dueSoonCount))
        scheduleDeadlineCrossing(nearestDeadline)
      } catch {
        // 通信できない場合は表情の更新を諦め、直前の状態のままにする
      }
    }

    void refresh()
    // タスクの作成/更新/完了切り替え/削除の直後、mainプロセスから即座に通知される
    const unsubscribe = window.mogulis.onDataChanged(() => void refresh())
    return () => {
      cancelled = true
      clearTimeout(deadlineCrossingTimer)
      unsubscribe()
    }
  }, [])

  // タスク状況が変わるたびに、もぐたウィンドウ自体の大きさをtierに応じて変える
  useEffect(() => {
    void window.mogulis.resizeMascotWindow(tier)
  }, [tier])

  return tier
}
