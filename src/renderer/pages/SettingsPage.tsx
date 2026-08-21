import { useEffect, useState, type FormEvent } from 'react'
import { format, parseISO } from 'date-fns'
import { KeyRound, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { ConfirmDialog } from '@renderer/components/feedback/ConfirmDialog'
import { ErrorState } from '@renderer/components/feedback/ErrorState'
import { LoadingState } from '@renderer/components/feedback/LoadingState'
import { useToast } from '@renderer/components/feedback/ToastProvider'
import {
  useApiPortSettings,
  useDeleteGeminiApiKey,
  useGeminiSettings,
  useResetApiPort,
  useSaveApiPort,
  useSaveGeminiApiKey
} from '@renderer/hooks/useGeminiSettings'
import { useOnboardingStore } from '@renderer/stores/onboardingStore'

const inputClass =
  'w-full rounded-xl border border-secondary/50 bg-surface px-3 py-2 text-sm text-text-base focus:border-primary focus:outline-none disabled:opacity-50'

export function SettingsPage(): JSX.Element {
  const { showToast } = useToast()
  const navigate = useNavigate()
  const resetOnboarding = useOnboardingStore((state) => state.resetOnboarding)
  const settingsQuery = useGeminiSettings()
  const apiPortQuery = useApiPortSettings()
  const saveOperation = useSaveGeminiApiKey()
  const deleteMutation = useDeleteGeminiApiKey()
  const saveApiPortMutation = useSaveApiPort()
  const resetApiPortMutation = useResetApiPort()
  const [apiKey, setApiKey] = useState('')
  const [apiPortInput, setApiPortInput] = useState('')
  const [apiPortError, setApiPortError] = useState<string | null>(null)
  const [restartRequired, setRestartRequired] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)

  useEffect(() => {
    if (apiPortQuery.data) setApiPortInput(String(apiPortQuery.data.apiPort))
  }, [apiPortQuery.data])

  if (settingsQuery.isLoading || apiPortQuery.isLoading) {
    return <LoadingState label="設定を読み込み中…" />
  }
  if (settingsQuery.isError || apiPortQuery.isError || !settingsQuery.data || !apiPortQuery.data) {
    return (
      <ErrorState
        error={settingsQuery.error ?? apiPortQuery.error}
        onRetry={() => {
          void settingsQuery.refetch()
          void apiPortQuery.refetch()
        }}
      />
    )
  }

  const status = settingsQuery.data
  const isSubmitting =
    saveOperation.isPending ||
    deleteMutation.isPending ||
    saveApiPortMutation.isPending ||
    resetApiPortMutation.isPending

  const handleSave = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (isSubmitting) return

    try {
      await saveOperation.save(apiKey)
      setApiKey('')
      showToast(
        status.configured
          ? 'Gemini APIキーを変更しました。'
          : 'Gemini APIキーを保存しました。',
        'success'
      )
    } catch (error) {
      showToast(errorMessage(error, 'APIキーの保存に失敗しました。'), 'error')
    }
  }

  const handleDelete = (): void => {
    if (isSubmitting) return
    setConfirmDeleteOpen(false)
    deleteMutation.mutate(undefined, {
      onSuccess: () => {
        setApiKey('')
        showToast('Gemini APIキーを削除しました。', 'success')
      },
      onError: (error) => {
        showToast(errorMessage(error, 'APIキーの削除に失敗しました。'), 'error')
      }
    })
  }

  const handleApiPortSave = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (isSubmitting) return
    const apiPort = parseApiPortInput(apiPortInput)
    if (apiPort === null) {
      setApiPortError('1024～65535の整数を入力してください。')
      return
    }
    setApiPortError(null)
    saveApiPortMutation.mutate(apiPort, {
      onSuccess: (settings) => {
        setApiPortInput(String(settings.apiPort))
        setRestartRequired(true)
        showToast('ローカルAPIポートを保存しました。', 'success')
      },
      onError: (error) => {
        setApiPortError(errorMessage(error, 'ポートの保存に失敗しました。'))
      }
    })
  }

  const handleApiPortReset = (): void => {
    if (isSubmitting) return
    setApiPortError(null)
    resetApiPortMutation.mutate(undefined, {
      onSuccess: (settings) => {
        setApiPortInput(String(settings.apiPort))
        setRestartRequired(true)
        showToast('ローカルAPIポートを3000に戻しました。', 'success')
      },
      onError: (error) => {
        setApiPortError(errorMessage(error, 'ポートを3000に戻せませんでした。'))
      }
    })
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-bold text-text-base">設定</h1>
        <p className="mt-1 text-sm text-muted">Gemini APIの利用に必要なキーを安全に保存します。</p>
      </div>

      <section className="space-y-5 rounded-2xl border border-secondary/30 bg-surface p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            <KeyRound className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h2 className="font-semibold text-text-base">Gemini APIキー</h2>
            {status.configured ? (
              <div className="mt-2 space-y-1 text-sm">
                <p className="flex items-center gap-1.5 font-medium text-success">
                  <ShieldCheck className="h-4 w-4" />設定済み
                </p>
                <p className="font-mono text-text-base">{status.maskedKey}</p>
                {status.updatedAt && (
                  <p className="text-xs text-muted">
                    最終更新: {format(parseISO(status.updatedAt), 'yyyy年M月d日 HH:mm')}
                  </p>
                )}
              </div>
            ) : (
              <p className="mt-2 text-sm text-muted">
                APIキーは未設定です。画像解析を利用する前にキーを保存してください。
              </p>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-3 border-t border-secondary/30 pt-4">
          <div>
            <label
              htmlFor="gemini-api-key"
              className="mb-1 block text-sm font-medium text-text-base"
            >
              {status.configured ? '新しいAPIキー' : 'APIキー'}
            </label>
            <input
              id="gemini-api-key"
              type="password"
              autoComplete="off"
              required
              minLength={16}
              maxLength={512}
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              disabled={isSubmitting}
              placeholder={
                status.configured
                  ? '変更する場合のみ入力してください'
                  : 'Gemini APIキーを入力'
              }
              className={inputClass}
            />
            <p className="mt-1.5 text-xs text-muted">
              保存済みのキーは再表示されません。OSの暗号化機能を使って保存します。
            </p>
            <p className="mt-1 text-xs text-muted">
              画像解析を実行すると、選択した画像がGoogle Gemini APIへ送信されます。
            </p>
          </div>

          <div className="flex flex-wrap justify-end gap-2">
            {status.configured && (
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(true)}
                disabled={isSubmitting}
                className="flex items-center gap-1.5 rounded-full border border-danger/40 px-4 py-2 text-sm font-medium text-danger transition hover:bg-danger/5 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" />
                APIキーを削除
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmitting || apiKey.length === 0}
              className="rounded-full bg-primary px-6 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {saveOperation.isPending
                ? '保存中…'
                : status.configured
                  ? 'APIキーを変更'
                  : 'APIキーを保存'}
            </button>
          </div>
        </form>
      </section>

      <section className="space-y-4 rounded-2xl border border-secondary/30 bg-surface p-5">
        <div>
          <h2 className="font-semibold text-text-base">ローカルAPIポート</h2>
          <p className="mt-1 text-sm text-muted">
            通常は変更する必要はありません。他のアプリとポートが競合する場合のみ変更してください。
          </p>
          <p className="mt-1 text-sm font-medium text-danger">わからない場合は触らないでね！</p>
        </div>

        <form onSubmit={handleApiPortSave} className="space-y-3 border-t border-secondary/30 pt-4">
          <div>
            <label htmlFor="api-port" className="mb-1 block text-sm font-medium text-text-base">
              ポート番号
            </label>
            <input
              id="api-port"
              type="number"
              inputMode="numeric"
              min={1024}
              max={65535}
              step={1}
              required
              value={apiPortInput}
              onChange={(event) => {
                setApiPortInput(event.target.value)
                setApiPortError(null)
              }}
              disabled={isSubmitting}
              className={inputClass}
            />
            {apiPortError && <p className="mt-1.5 text-sm text-danger">{apiPortError}</p>}
          </div>

          {restartRequired && (
            <p role="status" className="rounded-xl bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
              変更はMoguLisの再起動後に反映されます。
            </p>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={handleApiPortReset}
              disabled={isSubmitting}
              className="rounded-full border border-primary/50 px-4 py-2 text-sm font-medium text-primary transition hover:bg-primary/5 disabled:opacity-50"
            >
              3000に戻す
            </button>
            <button
              type="submit"
              disabled={isSubmitting || apiPortInput.length === 0}
              className="rounded-full bg-primary px-6 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
            >
              ポートを保存
            </button>
          </div>
        </form>
      </section>

      <section className="flex items-center justify-between rounded-2xl border border-secondary/30 bg-surface p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-primary/10 p-2 text-primary">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-semibold text-text-base">チュートリアル</h2>
            <p className="mt-1 text-sm text-muted">もぐたが画面の使い方をもう一度案内します。</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            resetOnboarding()
            navigate('/onboarding')
          }}
          className="shrink-0 rounded-full border border-primary/50 px-4 py-2 text-sm font-medium text-primary transition hover:bg-primary/5"
        >
          もう一度見る
        </button>
      </section>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Gemini APIキーを削除しますか？"
        description="削除後は、再設定するまで画像解析を利用できません。"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  )
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}

function parseApiPortInput(value: string): number | null {
  if (!/^\d+$/.test(value)) return null
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) return null
  return port
}
