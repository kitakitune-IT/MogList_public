import { getRuntimeApiBaseUrl } from '@renderer/services/api/runtimeConfig'

export async function fetchMascotJson<T>(path: string, signal?: AbortSignal): Promise<T | null> {
  try {
    const baseUrl = await getRuntimeApiBaseUrl()
    const url = `${baseUrl}${path}`
    const response = signal ? await fetch(url, { signal }) : await fetch(url)
    if (!response.ok) return null
    return (await response.json()) as T
  } catch {
    return null
  }
}

export async function fetchMascotTaskCount(filter: string): Promise<number> {
  const data = await fetchMascotJson<{ total: number }>(
    `/tasks?filter=${filter}&pageSize=1`
  )
  if (!data) throw new Error('Failed to fetch task count')
  return data.total
}

/**
 * これから来る締切のうち、最も近いもの(ISO文字列)を1件取得する。無ければnull。
 * 「24時間前になったら再判定する」タイマーを張るためのものなので、既に過ぎた締切は対象外。
 * `incomplete`だと期限切れが必ず先頭に来てしまい、次に来る締切のタイマーを
 * 張れないままになっていた。
 */
export async function fetchNearestUpcomingDeadline(): Promise<string | null> {
  const data = await fetchMascotJson<{ tasks: { deadline: string }[] }>(
    '/tasks?filter=upcoming&sort=deadlineAsc&pageSize=1'
  )
  if (!data) throw new Error('Failed to fetch nearest deadline')
  return data.tasks[0]?.deadline ?? null
}
