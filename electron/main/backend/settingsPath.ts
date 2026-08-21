import { join } from 'node:path'

export function resolveSettingsFilePath(userDataPath: string): string {
  return join(userDataPath, 'data', 'settings.json')
}
