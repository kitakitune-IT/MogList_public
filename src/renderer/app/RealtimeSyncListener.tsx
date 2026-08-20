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
 */

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@renderer/hooks/queryKeys'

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

  return null
}
