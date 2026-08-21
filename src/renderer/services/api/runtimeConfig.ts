import type { RuntimeApiConfig } from '@shared/constants'

let runtimeApiConfigPromise: Promise<RuntimeApiConfig> | null = null

export function getRuntimeApiConfig(): Promise<RuntimeApiConfig> {
  if (!runtimeApiConfigPromise) {
    runtimeApiConfigPromise = window.mogulis.getRuntimeApiConfig().then((config) =>
      Object.freeze({ ...config })
    )
  }
  return runtimeApiConfigPromise
}

export async function getRuntimeApiBaseUrl(): Promise<string> {
  return (await getRuntimeApiConfig()).baseUrl
}

/** Test-only cache reset; production code resolves the Main-owned value once per window. */
export function resetRuntimeApiConfigCacheForTests(): void {
  runtimeApiConfigPromise = null
}
