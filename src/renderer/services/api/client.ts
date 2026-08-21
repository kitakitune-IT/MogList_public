/**
 * このファイルは何をするファイルか:
 * 実APIと通信するためのaxios(HTTP通信ライブラリ)インスタンスと、
 * モックAPIを使うかどうかの判定フラグを定義するファイルです。
 * 他のAPIサービスファイル(taskApi.ts等)はすべてこのファイルを経由します。
 *
 * このファイルの中でやっていること:
 * - MainがBackend起動前に確定したruntime API URLをpreload IPC経由で一度だけ読み込む
 * - `USE_MOCK_API`: `.env`の`VITE_USE_MOCK_API`が"true"かどうかで、
 *   モックAPI/実APIのどちらを使うかを判定する
 * - `httpClient`: runtime URLをrequest interceptorで設定する共通axiosインスタンス
 *   (タイムアウトを15秒に設定)
 */

import axios from 'axios'
import { getRuntimeApiBaseUrl } from './runtimeConfig'

// 環境変数の値(文字列)を真偽値に変換する。"true"という文字列の時だけモックモードにする
export const USE_MOCK_API: boolean = import.meta.env.VITE_USE_MOCK_API === 'true'

export const httpClient = axios.create({
  timeout: 15000
})

httpClient.interceptors.request.use(async (config) => {
  config.baseURL = await getRuntimeApiBaseUrl()
  return config
})
