import type { RuntimeApiConfig } from '@shared/constants'

export class BackendStartupError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly host: string,
    readonly port: number | null,
    readonly settingsFilePath: string,
    options?: ErrorOptions
  ) {
    super(message, options)
    this.name = 'BackendStartupError'
  }
}

export function toBackendStartupError(
  error: unknown,
  runtimeApiConfig: RuntimeApiConfig | null,
  settingsFilePath: string,
  fallbackHost: string
): BackendStartupError {
  if (error instanceof BackendStartupError) return error
  const code = errorCode(error) ?? (runtimeApiConfig ? 'BACKEND_STARTUP_FAILED' : 'SETTINGS_READ_FAILED')
  const message = error instanceof Error ? error.message : String(error)
  return new BackendStartupError(
    message,
    code,
    runtimeApiConfig?.host ?? fallbackHost,
    runtimeApiConfig?.port ?? null,
    settingsFilePath,
    { cause: error }
  )
}

export function backendStartupLogFields(error: BackendStartupError): Record<string, unknown> {
  return {
    code: error.code,
    host: error.host,
    port: error.port ?? 'unresolved',
    settingsFilePath: error.settingsFilePath,
    message: error.message
  }
}

export function backendStartupDialogMessage(error: BackendStartupError): string {
  const settingsNotice =
    `設定ファイル:\n${error.settingsFilePath}\n\n` +
    '手動で変更する場合はapiPort以外の項目を変更しないでください。'

  if (error.code === 'EADDRINUSE' && error.port !== null) {
    return (
      `ローカルAPIポート ${error.port} を使用できませんでした。\n` +
      '他のアプリがこのポートを使用している可能性があります。\n\n' +
      settingsNotice
    )
  }

  if (error.code === 'SETTINGS_READ_FAILED') {
    return (
      'ローカルAPI設定を読み込めませんでした。apiPortが1024～65535の整数か確認してください。\n\n' +
      settingsNotice
    )
  }

  const target = error.port === null ? error.host : `${error.host}:${error.port}`
  return `ローカルAPIサーバー (${target}) を起動できませんでした。\n\n${settingsNotice}`
}

function errorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) return null
  return typeof error.code === 'string' ? error.code : null
}
