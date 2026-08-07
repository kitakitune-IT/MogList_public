// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { buildGeminiInputParts } from './geminiAnalysisClient'
import type { AnalysisInput } from './analysisInput'

describe('Gemini analysis input parts', () => {
  it.each([
    { input: { kind: 'image', mimeType: 'image/png', data: Buffer.from([1, 2, 3]) } as AnalysisInput },
    { input: { kind: 'pdf', mimeType: 'application/pdf', data: Buffer.from('%PDF-1.7') } as AnalysisInput }
  ])('sends $input.kind bytes as one inlineData part', ({ input }) => {
    expect(buildGeminiInputParts(input)).toEqual([
      { inlineData: { data: input.kind === 'text' ? '' : input.data.toString('base64'), mimeType: input.kind === 'text' ? '' : input.mimeType } }
    ])
  })

  it('sends text as one unmodified text part without Base64', () => {
    const text = '日本語\n全角：２０２６／０８／０８'
    expect(buildGeminiInputParts({ kind: 'text', text })).toEqual([{ text }])
  })
})
