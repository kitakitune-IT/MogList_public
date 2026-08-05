import type { GeminiApiKeyStatus, SaveGeminiApiKeyInput } from '@shared/types/api'
import { httpClient } from './client'
import { toApiError } from './errors'

const path = '/settings/gemini-api-key'

/** 設定APIはモックモードに関係なく、Electron MainのローカルAPIを使用する。 */
export async function getGeminiApiKeyStatus(): Promise<GeminiApiKeyStatus> {
  try {
    const { data } = await httpClient.get<GeminiApiKeyStatus>(path)
    return data
  } catch (error) {
    throw toApiError(error)
  }
}

export async function saveGeminiApiKey(apiKey: string): Promise<GeminiApiKeyStatus> {
  const input: SaveGeminiApiKeyInput = { apiKey }
  try {
    const { data } = await httpClient.put<GeminiApiKeyStatus>(path, input)
    return data
  } catch (error) {
    throw toApiError(error)
  }
}

export async function deleteGeminiApiKey(): Promise<void> {
  try {
    await httpClient.delete(path)
  } catch (error) {
    throw toApiError(error)
  }
}

