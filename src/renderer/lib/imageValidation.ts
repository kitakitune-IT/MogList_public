/**
 * このファイルは何をするファイルか:
 * ドラッグ&ドロップやスクリーンショットで得た画像/PDFファイルが、
 * 「対応している形式か」「サイズが大きすぎないか」をチェックする関数を定義するファイルです。
 *
 * このファイルの中でやっていること:
 * - `validateImageFile`: 既存の画像専用チェック
 * - `validateAnalysisFile`: 画像/PDFの種別とサイズを検証する共通チェック
 */

import { ACCEPTED_IMAGE_MIME_TYPES, MAX_IMAGE_SIZE_BYTES } from '@shared/constants'

// バリデーション結果の型(okがfalseの場合はcode/messageに理由が入る)
export interface ImageValidationResult {
  ok: boolean
  code?: 'UNSUPPORTED_FILE_TYPE' | 'FILE_TOO_LARGE'
  message?: string
}

export type AnalysisFileKind = 'image' | 'pdf'

export type AnalysisFileValidationResult =
  | { ok: true; kind: AnalysisFileKind; file: File }
  | {
      ok: false
      code: 'UNSUPPORTED_FILE_TYPE' | 'FILE_TOO_LARGE'
      message: string
    }

export const PDF_MIME_TYPE = 'application/pdf'

export function validateImageFile(file: Pick<File, 'type' | 'size'>): ImageValidationResult {
  // 対応形式(PNG/JPEG/WEBP)以外は拒否する
  if (!ACCEPTED_IMAGE_MIME_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_MIME_TYPES)[number])) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: '対応していないファイル形式です（PNG・JPG・JPEG・WEBPのみ）'
    }
  }
  // 10MBを超えるファイルは拒否する
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: 'ファイルサイズが大きすぎます（最大10MB）'
    }
  }
  return { ok: true }
}

/**
 * OSがPDFのMIMEを空で渡す場合だけ、.pdf拡張子を補助情報として受け付ける。
 * 明示された非PDF MIMEは、ファイル名が.pdfでも受け付けない。
 */
export function normalizePdfFile(file: File): File | null {
  if (file.type === PDF_MIME_TYPE) return file
  if (file.type !== '' || !file.name.toLowerCase().endsWith('.pdf')) return null
  return new File([file], file.name, { type: PDF_MIME_TYPE, lastModified: file.lastModified })
}

/** マスコットへのドロップで許可する画像/PDFを同じ上限で検証する。 */
export function validateAnalysisFile(file: File): AnalysisFileValidationResult {
  if (ACCEPTED_IMAGE_MIME_TYPES.includes(file.type as (typeof ACCEPTED_IMAGE_MIME_TYPES)[number])) {
    const imageValidation = validateImageFile(file)
    if (imageValidation.ok) return { ok: true, kind: 'image', file }
    return {
      ok: false,
      code: imageValidation.code ?? 'FILE_TOO_LARGE',
      message: imageValidation.message ?? 'ファイルサイズが大きすぎます（最大10MB）'
    }
  }

  const pdf = normalizePdfFile(file)
  if (!pdf) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FILE_TYPE',
      message: '対応していないファイル形式です（PNG・JPG・JPEG・WEBP・PDFのみ）'
    }
  }
  if (pdf.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: 'ファイルサイズが大きすぎます（最大10MB）'
    }
  }
  return { ok: true, kind: 'pdf', file: pdf }
}
