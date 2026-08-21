/**
 * このファイルは何をするファイルか:
 * メインプロセスからのリアルタイムpush通知(課題データの変更・内蔵バックエンドの
 * 起動状態)を受け取り、TanStack Queryのキャッシュを無効化するだけの、
 * 画面には何も表示しないコンポーネントです。固定間隔のポーリングの代わりに使います。
 *
 * このファイルの中でやっていること:
 * - `window.mogulis.onDataChanged` を購読し、通知が来たら課題一覧・詳細の
 *   キャッシュを古いものとしてマークして再取得させる
 * - `window.mogulis.onBackendStatus` を購読し、起動/停止のタイミングだけ
 *   ヘルスチェックのキャッシュを再取得させる
 * - 「今日」「期限切れ」「24時間以内」「今週」は、データが変わらなくても
 *   時計が進むだけで結果が変わるフィルタなので、時間経過でもキャッシュを
 *   無効化する。これが無いと、常駐したまま日付をまたいだ時にサイドバーの件数だけ
 *   前日のまま残り、「今日 1」と表示されているのに開くと空、という食い違いが起きていた
 *   - 日付が変わった瞬間(ローカル時間の深夜0時)にちょうど1回起きて無効化する
 *   - それとは別に、締切が過ぎた瞬間を拾うため一定間隔でも無効化する
 */

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@renderer/hooks/queryKeys'

// 締切を跨いだ瞬間(「24時間以内」→「期限切れ」等)を拾うための再取得間隔
const TIME_BASED_REFRESH_MS = 60_000

/** 次のローカル深夜0時までの残りミリ秒を返す */
function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return nextMidnight.getTime() - now.getTime()
}

export function RealtimeSyncListener(): null {
  const queryClient = useQueryClient()

  useEffect(() => {
    const unsubscribeData = window.mogulis.onDataChanged(() => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] })
    })
    const unsubscribeBackend = window.mogulis.onBackendStatus(() => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.health() })
    })
    return () => {
      unsubscribeData()
      unsubscribeBackend()
    }
  }, [queryClient])

  // 日付が変わった瞬間に、時刻に依存するフィルタの件数を作り直す
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>

    const scheduleNextMidnight = (): void => {
      // ちょうど0時だと端末の時計のズレで前日扱いになりうるため、少しだけ後ろへずらす
      timer = setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: ['tasks'] })
        scheduleNextMidnight()
      }, msUntilNextLocalMidnight() + 1_000)
    }

    scheduleNextMidnight()
    return () => clearTimeout(timer)
  }, [queryClient])

  // 個々の締切を跨いだ瞬間(「24時間以内」「期限切れ」の入れ替わり)を拾う
  useEffect(() => {
    const interval = setInterval(() => {
      void queryClient.invalidateQueries({ queryKey: ['tasks'] })
    }, TIME_BASED_REFRESH_MS)
    return () => clearInterval(interval)
  }, [queryClient])

  return null
}
