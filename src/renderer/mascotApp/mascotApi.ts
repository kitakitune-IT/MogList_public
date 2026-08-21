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

export async function fetchNearestIncompleteDeadline(): Promise<string | null> {
  const data = await fetchMascotJson<{ tasks: { deadline: string }[] }>(
    '/tasks?filter=incomplete&sort=deadlineAsc&pageSize=1'
  )
  if (!data) throw new Error('Failed to fetch nearest deadline')
  return data.tasks[0]?.deadline ?? null
}
