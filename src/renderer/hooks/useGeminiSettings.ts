import { useCallback, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { GeminiApiKeyStatus } from '@shared/types/api'
import {
  deleteGeminiApiKey,
  getGeminiApiKeyStatus,
  saveGeminiApiKey
} from '@renderer/services/api/settingsApi'
import { queryKeys } from './queryKeys'

export function useGeminiSettings() {
  return useQuery({
    queryKey: queryKeys.geminiApiKeySettings(),
    queryFn: getGeminiApiKeyStatus
  })
}

/**
 * 生のキーをTanStack Queryのmutation cacheへ保持しない保存フック。
 * キャッシュへ入れるのはバックエンドが返すマスク済み状態だけに限定する。
 */
export function useSaveGeminiApiKey() {
  const queryClient = useQueryClient()
  const activePromise = useRef<Promise<GeminiApiKeyStatus> | null>(null)
  const [isPending, setIsPending] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const save = useCallback(
    (apiKey: string): Promise<GeminiApiKeyStatus> => {
      if (activePromise.current) return activePromise.current

      setIsPending(true)
      setError(null)
      const operation = saveGeminiApiKey(apiKey)
        .then((status) => {
          queryClient.setQueryData(queryKeys.geminiApiKeySettings(), status)
          return status
        })
        .catch((cause: unknown) => {
          const normalized =
            cause instanceof Error ? cause : new Error('APIキーの保存に失敗しました。')
          setError(normalized)
          throw normalized
        })
        .finally(() => {
          activePromise.current = null
          setIsPending(false)
        })

      activePromise.current = operation
      return operation
    },
    [queryClient]
  )

  return { save, isPending, isError: error !== null, error }
}

export function useDeleteGeminiApiKey() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: deleteGeminiApiKey,
    onSuccess: () => {
      const status: GeminiApiKeyStatus = {
        configured: false,
        maskedKey: null,
        updatedAt: null
      }
      queryClient.setQueryData(queryKeys.geminiApiKeySettings(), status)
    }
  })
}
