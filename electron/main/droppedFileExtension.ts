export function getDroppedFileExtension(mimeType: string): 'jpg' | 'png' | 'webp' | 'pdf' {
  if (mimeType === 'image/png') return 'png'
  if (mimeType === 'image/webp') return 'webp'
  if (mimeType === 'application/pdf') return 'pdf'
  return 'jpg'
}
