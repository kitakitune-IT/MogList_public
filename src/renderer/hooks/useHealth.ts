/**
 * このファイルは何をするファイルか:
 * APIサーバーのヘルスチェック(稼働状態)を取得するTanStack Queryフックです。
 * トップバーやダッシュボードの「API接続中」表示に使われます。
 *
 * このファイルの中でやっていること:
 * - `getHealth()` を呼び出す
 * - `staleTime: 30秒` → 取得結果を30秒間は「新鮮」とみなし、無駄な再取得をしない
 * - 固定間隔のポーリング(refetchInterval)は行わない。内蔵バックエンドの起動/停止は
 *   mainプロセスから`onBackendStatus`でpushされ、そのタイミングだけ
 *   `App.tsx`の`BackendStatusListener`がこのクエリを無効化して再取得させる
 */

import { useQuery } from '@tanstack/react-query'
import { getHealth } from '@renderer/services/api/healthApi'
import { queryKeys } from './queryKeys'

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health(),
    queryFn: getHealth,
    staleTime: 30_000
  })
}
