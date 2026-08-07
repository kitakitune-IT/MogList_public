import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AnalysisSourcePreview } from './AnalysisSourcePreview'

describe('AnalysisSourcePreview', () => {
  it('renders image sources as an image', () => {
    const file = new File(['image'], 'assignment.png', { type: 'image/png' })
    render(<AnalysisSourcePreview source={{ kind: 'image', file, previewUrl: 'blob:image' }} />)
    expect(screen.getByRole('img', { name: '元画像' })).toHaveAttribute('src', 'blob:image')
  })

  it('renders a bounded PDF card without passing the source URL to img', () => {
    const file = new File(['%PDF-'], '課題.pdf', { type: 'application/pdf' })
    render(<AnalysisSourcePreview source={{ kind: 'pdf', file }} imageSrc="http://local/source" />)
    expect(screen.getByTestId('pdf-source-preview')).toHaveTextContent('PDFから解析')
    expect(screen.getByText('課題.pdf')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })

  it('renders a bounded text card without displaying full text or an img', () => {
    render(<AnalysisSourcePreview source={{ kind: 'text', text: '秘密の長い課題本文' }} imageSrc="http://local/source" />)
    expect(screen.getByTestId('text-source-preview')).toHaveTextContent('テキストから解析')
    expect(screen.queryByText('秘密の長い課題本文')).not.toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})
