import { ApiError, type GeminiApiKeyStatus } from '@shared/types/api'
import { SettingsRepository } from '../repositories/settingsRepository'

export interface SecretEncryptionProvider {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

export interface GeminiApiKeyProvider {
  getDecryptedKey(): Promise<string | null>
  getStatus(): Promise<GeminiApiKeyStatus>
  save(apiKey: string): Promise<GeminiApiKeyStatus>
  delete(): Promise<void>
}

export const unavailableEncryptionProvider: SecretEncryptionProvider = {
  isEncryptionAvailable: () => false,
  encryptString: () => {
    throw new Error('Encryption is unavailable')
  },
  decryptString: () => {
    throw new Error('Encryption is unavailable')
  }
}

export class StoredGeminiApiKeyProvider implements GeminiApiKeyProvider {
  constructor(
    private readonly repository: SettingsRepository,
    private readonly encryption: SecretEncryptionProvider
  ) {}

  async getDecryptedKey(): Promise<string | null> {
    const stored = await this.readStoredKey()
    if (!stored) return null
    this.assertEncryptionAvailable()

    try {
      return this.encryption.decryptString(Buffer.from(stored.encryptedValue, 'base64'))
    } catch {
      throw apiKeyError(
        'API_KEY_STORAGE_READ_FAILED',
        '保存済みのAPIキーを読み込めませんでした。'
      )
    }
  }

  async getStatus(): Promise<GeminiApiKeyStatus> {
    const stored = await this.readStoredKey()
    if (!stored) return unconfiguredStatus()
    return {
      configured: true,
      maskedKey: `••••••••${stored.lastFour}`,
      updatedAt: stored.updatedAt
    }
  }

  async save(apiKey: string): Promise<GeminiApiKeyStatus> {
    this.assertEncryptionAvailable()

    let encryptedValue: string
    try {
      encryptedValue = this.encryption.encryptString(apiKey).toString('base64')
    } catch {
      throw apiKeyError(
        'API_KEY_STORAGE_WRITE_FAILED',
        'APIキーを暗号化して保存できませんでした。'
      )
    }

    const updatedAt = new Date().toISOString()
    try {
      await this.repository.saveGeminiApiKey({
        encryptedValue,
        lastFour: apiKey.slice(-4),
        updatedAt
      })
    } catch {
      throw apiKeyError(
        'API_KEY_STORAGE_WRITE_FAILED',
        'APIキーを暗号化して保存できませんでした。'
      )
    }

    return {
      configured: true,
      maskedKey: `••••••••${apiKey.slice(-4)}`,
      updatedAt
    }
  }

  async delete(): Promise<void> {
    try {
      await this.repository.deleteGeminiApiKey()
    } catch {
      throw apiKeyError(
        'API_KEY_STORAGE_WRITE_FAILED',
        '保存済みのAPIキーを削除できませんでした。'
      )
    }
  }

  private assertEncryptionAvailable(): void {
    if (!this.encryption.isEncryptionAvailable()) {
      throw apiKeyError(
        'API_KEY_STORAGE_UNAVAILABLE',
        'この環境ではAPIキーを安全に保存できません。'
      )
    }
  }

  private async readStoredKey() {
    try {
      return await this.repository.getGeminiApiKey()
    } catch {
      throw apiKeyError(
        'API_KEY_STORAGE_READ_FAILED',
        '保存済みのAPIキー情報を読み込めませんでした。'
      )
    }
  }
}

export function unconfiguredStatus(): GeminiApiKeyStatus {
  return { configured: false, maskedKey: null, updatedAt: null }
}

function apiKeyError(
  code:
    | 'API_KEY_STORAGE_UNAVAILABLE'
    | 'API_KEY_STORAGE_READ_FAILED'
    | 'API_KEY_STORAGE_WRITE_FAILED',
  message: string
): ApiError {
  return new ApiError({ code, message })
}
