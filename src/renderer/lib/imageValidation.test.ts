/**
 * このファイルは何をするファイルか:
 * `imageValidation.ts` の `validateImageFile` が正しく動くかを確認する
 * 単体テストファイルです。
 *
 * このファイルの中でやっていること:
 * - 対応形式(png/jpeg/webp)かつサイズ内であれば合格することを確認する
 * - 非対応形式(pdf等)は不合格になり、正しいエラーコードが返ることを確認する
 * - 10MBを超えるファイルは不合格になり、正しいエラーコードが返ることを確認する
 */

import { describe, expect, it } from 'vitest'
import { normalizePdfFile, validateAnalysisFile, validateImageFile } from './imageValidation'

describe('validateImageFile', () => {
  it('accepts png/jpg/jpeg/webp within the size limit', () => {
    // 対応形式でサイズも小さければ、すべて合格(ok: true)になることを確認する
    expect(validateImageFile({ type: 'image/png', size: 1024 }).ok).toBe(true)
    expect(validateImageFile({ type: 'image/jpeg', size: 1024 }).ok).toBe(true)
    expect(validateImageFile({ type: 'image/webp', size: 1024 }).ok).toBe(true)
  })

  it('rejects unsupported file types', () => {
    // PDF等の非対応形式は不合格になり、UNSUPPORTED_FILE_TYPEが返ることを確認する
    const result = validateImageFile({ type: 'application/pdf', size: 1024 })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('UNSUPPORTED_FILE_TYPE')
  })

  it('rejects files larger than 10MB', () => {
    // 10MBを超えるファイルは不合格になり、FILE_TOO_LARGEが返ることを確認する
    const result = validateImageFile({ type: 'image/png', size: 11 * 1024 * 1024 })
    expect(result.ok).toBe(false)
    expect(result.code).toBe('FILE_TOO_LARGE')
  })
})

describe('validateAnalysisFile', () => {
  it.each(['image/png', 'image/jpeg', 'image/webp'])(
    'accepts %s as an image analysis source',
    (type) => {
      const file = new File(['image'], 'task-image', { type })
      expect(validateAnalysisFile(file)).toMatchObject({ ok: true, kind: 'image', file })
    }
  )

  it('accepts application/pdf as a PDF analysis source', () => {
    const file = new File(['%PDF-1.7'], '課題.pdf', { type: 'application/pdf' })
    expect(validateAnalysisFile(file)).toMatchObject({ ok: true, kind: 'pdf', file })
  })

  it('normalizes an empty MIME only when the file name ends in .pdf', () => {
    const file = new File(['%PDF-1.7'], '課題.PDF', { type: '' })
    const normalized = normalizePdfFile(file)
    expect(normalized).not.toBeNull()
    expect(normalized).toMatchObject({ name: '課題.PDF', type: 'application/pdf' })
    expect(validateAnalysisFile(file)).toMatchObject({ ok: true, kind: 'pdf' })
  })

  it('does not trust a .pdf extension when an explicit non-PDF MIME is present', () => {
    const file = new File(['not pdf'], '偽装.pdf', { type: 'image/png' })
    expect(validateAnalysisFile(file)).toMatchObject({ ok: true, kind: 'image' })

    const text = new File(['not pdf'], '偽装.pdf', { type: 'text/plain' })
    expect(validateAnalysisFile(text)).toMatchObject({ ok: false, code: 'UNSUPPORTED_FILE_TYPE' })
  })

  it('applies the existing 10MB limit to both images and PDFs', () => {
    const oversizedBytes = new Uint8Array(10 * 1024 * 1024 + 1)
    expect(validateAnalysisFile(new File([oversizedBytes], 'large.png', { type: 'image/png' }))).toMatchObject({
      ok: false,
      code: 'FILE_TOO_LARGE'
    })
    expect(validateAnalysisFile(new File([oversizedBytes], 'large.pdf', { type: 'application/pdf' }))).toMatchObject({
      ok: false,
      code: 'FILE_TOO_LARGE'
    })
  })
})
