// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { backendStartupDialogMessage, backendStartupLogFields, BackendStartupError } from './startupError'

describe('backend startup diagnostics', () => {
  it('includes conflict details and the absolute settings path without settings contents', () => {
    const error = new BackendStartupError(
      'address already in use',
      'EADDRINUSE',
      '127.0.0.1',
      4000,
      'C:\\Users\\student\\AppData\\Roaming\\mogulis\\data\\settings.json'
    )
    expect(backendStartupLogFields(error)).toEqual({
      code: 'EADDRINUSE',
      host: '127.0.0.1',
      port: 4000,
      settingsFilePath: error.settingsFilePath,
      message: 'address already in use'
    })
    const dialog = backendStartupDialogMessage(error)
    expect(dialog).toContain('ローカルAPIポート 4000')
    expect(dialog).toContain(error.settingsFilePath)
    expect(dialog).toContain('apiPort以外の項目を変更しないでください')
    expect(dialog).not.toContain('encryptedValue')
  })
})
