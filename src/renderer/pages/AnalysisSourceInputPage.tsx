import { FileText } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { normalizePdfFile } from '@renderer/lib/imageValidation'
import { usePendingAnalysisSourceStore } from '@renderer/stores/pendingAnalysisSourceStore'

export const MAX_ANALYSIS_TEXT_LENGTH = 100_000

interface AnalysisSourceInputPageProps {
  kind: 'text' | 'pdf'
}

export function takeSelectedFile(input: HTMLInputElement): { file: File | null; count: number } {
  const files = input.files
  const count = files?.length ?? 0
  // FileListはinput.valueを空にすると同時に空になるため、先にFile参照を退避する。
  const file =
    count > 0
      ? ((typeof files?.item === 'function' ? files.item(0) : files?.[0]) ?? null)
      : null
  input.value = ''
  return { file, count }
}

export function AnalysisSourceInputPage({ kind }: AnalysisSourceInputPageProps): JSX.Element {
  const navigate = useNavigate()
  const setPendingSource = usePendingAnalysisSourceStore((state) => state.setPendingSource)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const pickerOpenedRef = useRef(false)
  const [text, setText] = useState('')
  const [pdfError, setPdfError] = useState<string | null>(null)

  useEffect(() => {
    // Entering either input route discards every previous image/PDF/text source.
    setPendingSource(null)
    if (kind === 'text') {
      textareaRef.current?.focus()
    } else if (!pickerOpenedRef.current) {
      pickerOpenedRef.current = true
      fileInputRef.current?.click()
    }
  }, [kind, setPendingSource])

  const submitText = (event: FormEvent): void => {
    event.preventDefault()
    if (text.trim().length === 0 || text.length > MAX_ANALYSIS_TEXT_LENGTH) return
    setPendingSource({ kind: 'text', text })
    navigate('/analyzing')
  }

  const selectPdf = (event: ChangeEvent<HTMLInputElement>): void => {
    const { file: selectedFile, count } = takeSelectedFile(event.currentTarget)
    if (count === 0 || !selectedFile) return
    if (count !== 1) {
      setPdfError('PDFは1件だけ選択してください。')
      return
    }
    const file = normalizePdfFile(selectedFile)
    if (!file) {
      setPdfError('PDF形式のファイルを選択してください。')
      return
    }
    setPdfError(null)
    setPendingSource({ kind: 'pdf', file })
    navigate('/analyzing')
  }

  const cancel = (): void => {
    setPendingSource(null)
    navigate('/tasks')
  }

  if (kind === 'pdf') {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,application/pdf"
          className="hidden"
          onChange={selectPdf}
          aria-label="解析するPDF"
        />
        <div className="rounded-2xl border border-secondary/60 bg-surface p-8 text-center shadow-sm">
          <FileText className="mx-auto h-16 w-16 text-primary" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-text-base">PDFから課題を解析</h1>
          <p className="mt-2 text-sm text-text-muted">課題情報を含むPDFを1件選択してください。</p>
          {pdfError && <p className="mt-3 text-sm text-danger">{pdfError}</p>}
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-white transition hover:opacity-90"
            >
              PDFを選択
            </button>
            <button
              type="button"
              onClick={cancel}
              className="rounded-full border border-secondary px-6 py-2.5 text-sm font-medium text-text-base transition hover:bg-background"
            >
              キャンセル
            </button>
          </div>
        </div>
      </div>
    )
  }

  const isEmpty = text.trim().length === 0
  const isTooLong = text.length > MAX_ANALYSIS_TEXT_LENGTH

  return (
    <form onSubmit={submitText} className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-text-base">テキストから課題を解析</h1>
        <p className="mt-2 text-sm text-text-muted">課題本文を貼り付けてください。</p>
      </div>
      <div>
        <textarea
          ref={textareaRef}
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={14}
          aria-label="課題本文"
          placeholder="ここに課題本文を貼り付け"
          className="w-full resize-y rounded-xl border border-primary/70 bg-surface px-4 py-3 text-sm text-text-base focus:border-primary focus:outline-none"
        />
        <div className="mt-1 flex justify-between text-xs">
          <span className={isTooLong ? 'text-danger' : 'text-text-muted'}>
            {isTooLong ? '100,000文字以内で入力してください。' : '改行・日本語・全角文字もそのまま解析されます。'}
          </span>
          <span className={isTooLong ? 'text-danger' : 'text-text-muted'}>
            {text.length.toLocaleString()} / {MAX_ANALYSIS_TEXT_LENGTH.toLocaleString()}
          </span>
        </div>
      </div>
      <div className="flex justify-end gap-3">
        <button
          type="button"
          onClick={cancel}
          className="rounded-full border border-secondary px-6 py-2.5 text-sm font-medium text-text-base transition hover:bg-background"
        >
          キャンセル
        </button>
        <button
          type="submit"
          disabled={isEmpty || isTooLong}
          className="rounded-full bg-primary px-7 py-2.5 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          解析開始
        </button>
      </div>
    </form>
  )
}
