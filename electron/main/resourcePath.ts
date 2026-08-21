import { app } from 'electron'
import path from 'node:path'

/**
 * 開発時はproject root、packaged時はwin-unpacked/resourcesを基準に、
 * electron-builderのextraResourcesで配置したruntime resourceを解決する。
 */
export function bundledResourcePath(fileName: string): string {
  const resourceRoot = app.isPackaged ? process.resourcesPath : app.getAppPath()
  return path.join(resourceRoot, 'resources', fileName)
}
