import { safeStorage } from 'electron'
import type { SecretEncryptionProvider } from '../services/geminiApiKeyProvider'

/** Electron固有のsafeStorageをバックエンドへ注入するMainプロセス用アダプター。 */
export function createSafeStorageEncryptionProvider(): SecretEncryptionProvider {
  return {
    isEncryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encryptString: (value) => safeStorage.encryptString(value),
    decryptString: (value) => safeStorage.decryptString(value)
  }
}

