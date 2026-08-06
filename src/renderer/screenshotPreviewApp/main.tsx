/**
 * このファイルは何をするファイルか:
 * スクショプレビューウィンドウ(screenshotPreview.html)のReactアプリを
 * 起動する入り口ファイルです。
 *
 * このファイルの中でやっていること:
 * - `screenshotPreview.html` 内の `#root` 要素に対して `<ScreenshotPreviewApp />` を描画する
 */

import React from 'react'
import ReactDOM from 'react-dom/client'
import { ScreenshotPreviewApp } from './ScreenshotPreviewApp'
import '../styles/index.css'

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <ScreenshotPreviewApp />
  </React.StrictMode>
)
