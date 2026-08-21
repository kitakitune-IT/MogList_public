/**
 * このファイルは何をするファイルか:
 * OSのタスクトレイ(Windowsなら画面右下の通知領域)にアプリのアイコンを表示し、
 * そこから「管理画面を開く」「もぐたを表示」「終了」ができるようにするファイルです。
 *
 * このファイルの中でやっていること:
 * - トレイアイコン用の画像を読み込む(もぐたの画像を32x32に縮小して使用)
 * - トレイアイコンを右クリックした時のメニュー(管理画面を開く/もぐたを表示/終了)を作る
 * - トレイアイコンを左クリックした時、もぐたが隠れていれば表示し、
 *   既に表示中ならメインウィンドウを開く
 * - マスコットが「しまう」で隠された後、ここから再表示できるようにする
 */

import { Menu, Tray, app, nativeImage } from 'electron'
import { bundledResourcePath } from './resourcePath'
import { createMainWindow, createMascotWindow, getMascotWindow, setQuitting } from './windows'

// トレイは1つだけ作れば十分なので、モジュール外側の変数に保持しておく
let tray: Tray | null = null

/**
 * 開発時はproject root/resources、packaged時はprocess.resourcesPath/resourcesを参照する。
 * packaged側はelectron-builderのextraResourcesで同じ画像一式を配置する。
 */
function trayIconPath(): string {
  return bundledResourcePath('moguta_normal.png')
}

/** トレイアイコンを作成する(既に作成済みなら使い回す) */
export function createTray(): Tray {
  if (tray) return tray

  // もぐたの画像を読み込み、トレイアイコンに適した32x32サイズに縮小する
  const icon = nativeImage.createFromPath(trayIconPath()).resize({ width: 32, height: 32 })

  // 万が一画像の読み込みに失敗した場合(isEmpty)は、空のアイコンで代用してクラッシュを防ぐ
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon)
  tray.setToolTip('moglist - 課題管理')

  // 右クリックで表示されるコンテキストメニューを作成する
  const menu = Menu.buildFromTemplate([
    {
      label: '管理画面を開く',
      click: () => createMainWindow()
    },
    {
      label: 'もぐたを表示',
      click: () => (getMascotWindow() ?? createMascotWindow()).show()
    },
    { type: 'separator' },
    {
      label: '終了',
      click: () => {
        // 「終了中」フラグを立ててからquit()することで、
        // windows.ts側のclose処理が「隠すだけ」ではなく「本当に閉じる」ようになる
        setQuitting(true)
        app.quit()
      }
    }
  ])

  tray.setContextMenu(menu)
  // トレイアイコンを左クリックした時、もぐたが「しまう」で隠れているなら優先して復元する。
  // 既に表示中(=しまわれていない)なら、従来通りメインウィンドウを開く。
  tray.on('click', () => {
    const mascotWindow = getMascotWindow()
    if (mascotWindow && !mascotWindow.isVisible()) {
      mascotWindow.show()
      return
    }
    createMainWindow()
  })

  return tray
}
