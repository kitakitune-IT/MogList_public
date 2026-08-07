/**
 * このファイルは何をするファイルか:
 * 画像・PDF・textのAI解析に関するAPI呼び出し関数を
 * まとめたファイルです。「バックエンドと実際に通信するか、モックを使うか」を
 * ここで切り替えており、画面側のコードはこの切り替えを意識しなくて済みます。
 *
 * このファイルの中でやっていること:
 * - `analyzeAssignment`: source種別に合う形式で送って共通の解析結果を得る
 * - `analyzeAssignmentImage`: 既存画像呼び出し向けの互換ラッパー
 *   - モックモード(`USE_MOCK_API`)なら、モックハンドラ関数を呼ぶだけ
 *   - 実APIモードなら、画像をmultipart/form-data形式でPOSTし、結果を受け取る
 * - `retryAnalysis`: 既存の解析IDに対して再解析を依頼する
 * - どちらも、実API通信でエラーが起きたら `toApiError` で共通のエラー形式に変換して投げる
 */

import type { AssignmentAnalysis } from '@shared/types/api'
import { httpClient, USE_MOCK_API } from './client'
import { toApiError } from './errors'
import { mockAnalyzeAssignment, mockRetryAnalysis } from '@renderer/mocks/handlers/assignmentAnalysisHandlers'

export const ANALYSIS_REQUEST_TIMEOUT_MS = 90_000

export type AssignmentAnalysisInput =
  | { kind: 'image'; file: File }
  | { kind: 'pdf'; file: File }
  | { kind: 'text'; text: string }

/** POST /assignment-analyses using the transport required by each source kind. */
export async function analyzeAssignment(source: AssignmentAnalysisInput): Promise<AssignmentAnalysis> {
  if (USE_MOCK_API) return mockAnalyzeAssignment(source)

  try {
    if (source.kind === 'text') {
      const { data } = await httpClient.post<AssignmentAnalysis>(
        '/assignment-analyses',
        { text: source.text },
        {
          timeout: ANALYSIS_REQUEST_TIMEOUT_MS,
          headers: { 'Content-Type': 'application/json' }
        }
      )
      return data
    }

    const formData = new FormData()
    formData.append(source.kind === 'image' ? 'image' : 'file', source.file)
    const { data } = await httpClient.post<AssignmentAnalysis>('/assignment-analyses', formData, {
      timeout: ANALYSIS_REQUEST_TIMEOUT_MS
    })
    return data
  } catch (error) {
    throw toApiError(error)
  }
}

/**
 * POST /assignment-analyses (multipart/form-data, field name "image")
 * See electron/main/backend/API.md for the full request/response contract.
 * (日本語訳: 画像ファイルを"image"というフィールド名でmultipart/form-data形式で送信する。
 *  リクエスト/レスポンスの詳しい仕様はBACKEND_HANDOFF.mdを参照)
 */
export async function analyzeAssignmentImage(file: File): Promise<AssignmentAnalysis> {
  return analyzeAssignment({ kind: 'image', file })
}

/** POST /assignment-analyses/:analysisId/retry */
export async function retryAnalysis(analysisId: string): Promise<AssignmentAnalysis> {
  if (USE_MOCK_API) return mockRetryAnalysis(analysisId)

  try {
    const { data } = await httpClient.post<AssignmentAnalysis>(
      `/assignment-analyses/${analysisId}/retry`,
      undefined,
      { timeout: ANALYSIS_REQUEST_TIMEOUT_MS }
    )
    return data
  } catch (error) {
    throw toApiError(error)
  }
}
