import { FileText, Type } from 'lucide-react'
import type { PendingAnalysisSource } from '@renderer/stores/pendingAnalysisSourceStore'
import { ImagePreview } from './ImagePreview'

interface AnalysisSourcePreviewProps {
  source: PendingAnalysisSource
  imageSrc?: string
  compact?: boolean
}

export function AnalysisSourcePreview({
  source,
  imageSrc,
  compact = false
}: AnalysisSourcePreviewProps): JSX.Element {
  if (source.kind === 'image') {
    if (!compact) return <ImagePreview src={imageSrc ?? source.previewUrl} />
    return (
      <img
        src={imageSrc ?? source.previewUrl}
        alt="解析中の画像"
        className="max-h-48 rounded-2xl border border-secondary/40 object-contain shadow"
      />
    )
  }

  const Icon = source.kind === 'pdf' ? FileText : Type
  const label = source.kind === 'pdf' ? 'PDFから解析' : 'テキストから解析'
  const detail = source.kind === 'pdf' ? source.file.name : '貼り付けた課題本文'

  return (
    <div
      className={`flex w-full flex-col items-center justify-center rounded-xl bg-secondary/20 px-6 text-center ${
        compact ? 'max-w-sm py-8' : 'h-80'
      }`}
      data-testid={`${source.kind}-source-preview`}
    >
      <Icon className="mb-3 h-14 w-14 text-primary" aria-hidden="true" />
      <p className="font-medium text-text-base">{label}</p>
      <p className="mt-1 max-w-full truncate text-sm text-text-muted" title={detail}>
        {detail}
      </p>
    </div>
  )
}
