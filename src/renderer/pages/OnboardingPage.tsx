/**
 * このファイルは何をするファイルか:
 * 初回起動チュートリアル画面(ルート `/onboarding`)です。
 * 裏側には実際の課題一覧画面(`TaskListPage`)をそのまま表示し、その上に
 * `OnboardingOverlay`でステップごとの説明とスポットライトを重ねます。
 * 「実際にアプリを触りながら、もぐたが使い方を教えてくれる」体験にするため、
 * 専用のダミー画面ではなく本物の画面をそのまま流用しています。
 *
 * このファイルの中でやっていること:
 * - `OnboardingOverlay`が完了(最終ステップ)またはスキップされたら、
 *   `hasSeenOnboarding`を永続化して`/tasks?filter=upcoming`へ遷移する
 */

import { useNavigate } from 'react-router-dom'
import { OnboardingOverlay } from '@renderer/components/onboarding/OnboardingOverlay'
import { useOnboardingStore } from '@renderer/stores/onboardingStore'
import { TaskListPage } from './TaskListPage'

export function OnboardingPage(): JSX.Element {
  const navigate = useNavigate()
  const markOnboardingSeen = useOnboardingStore((state) => state.markOnboardingSeen)

  const handleFinish = (): void => {
    markOnboardingSeen()
    navigate('/tasks?filter=upcoming', { replace: true })
  }

  return (
    <>
      <TaskListPage />
      <OnboardingOverlay onFinish={handleFinish} />
    </>
  )
}
