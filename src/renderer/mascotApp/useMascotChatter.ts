/**
 * このファイルは何をするファイルか:
 * もぐたが吹き出しでしゃべる内容を、30秒を1サイクルとして
 * 「タスク状況20秒→雑談10秒」の順で繰り返し表示するフックです(AI不使用)。
 *
 * このファイルの中でやっていること:
 * - `useMascotTaskTier`と同様、Electron内蔵バックエンドへ直接fetchする
 * - 30秒のサイクルを、タスク状況フェーズ(20秒)→雑談フェーズ(10秒)の順で
 *   `setTimeout`をつなげて繰り返す(`setInterval`ではなく、フェーズごとに
 *   表示時間が異なるため)
 * - タスク状況フェーズでは、その時点で言えるタスク状況の言い回し(直近の締切・
 *   未完了/期限切れ/24時間以内/今日/今週締切・完了数)全部からランダムに1つ選んで話す。
 *   24時間以内に締切のタスクがある時は、そのタスク名を含む念押しリマインドの
 *   言い回しを他の事実より多めに用意しておき、選ばれやすくしている
 * - 雑談フェーズでは、タスクと関係ない固定の一言(「なでてー」等)を1つ話す
 * - `enabled`がfalseの間(メニュー操作中・ドラッグ中・解析中など)はそのフェーズを
 *   スキップする(何も言わない)が、サイクルの時間配分そのものは崩さない
 * - タスク状況フェーズは`variant: 'task'`(赤系)、雑談フェーズは`variant: 'default'`
 *   (通常色)で表示し、一目で見分けられるようにする
 */

import { useEffect, useRef } from 'react'
import { DEFAULT_API_BASE_URL } from '@shared/constants'

// 30秒サイクル = タスク状況20秒 + 雑談10秒
const TASK_PHASE_MS = 20_000
const CHAT_PHASE_MS = 10_000

// AIを使わない、タスク状況とは関係ない固定の一言(雑談フェーズ専用)
const FLOURISH_PHRASES = [
  'なでてー',
  '今日もがんばろうね！',
  'もぐもぐ…お腹すいたな',
  'ちょっと一息つこう？',
  'きみのこと応援してるよ'
]

interface TaskFacts {
  nearestTask: { title: string; deadline: string } | null
  incompleteCount: number | null
  overdueCount: number | null
  dueSoonCount: number | null
  todayCount: number | null
  thisWeekCount: number | null
  completedCount: number | null
}

async function fetchJson<T>(path: string): Promise<T | null> {
  try {
    const response = await fetch(`${DEFAULT_API_BASE_URL}${path}`)
    if (!response.ok) return null
    return (await response.json()) as T
  } catch {
    return null
  }
}

function formatDeadline(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '締切不明'
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

async function fetchTaskFacts(): Promise<TaskFacts> {
  const [nearest, incomplete, overdue, dueSoon, today, thisWeek, completed] = await Promise.all([
    fetchJson<{ tasks: { title: string; deadline: string }[] }>(
      '/tasks?filter=incomplete&sort=deadlineAsc&pageSize=1'
    ),
    fetchJson<{ total: number }>('/tasks?filter=incomplete&pageSize=1'),
    fetchJson<{ total: number }>('/tasks?filter=overdue&pageSize=1'),
    fetchJson<{ total: number }>('/tasks?filter=dueSoon&pageSize=1'),
    fetchJson<{ total: number }>('/tasks?filter=today&pageSize=1'),
    fetchJson<{ total: number }>('/tasks?filter=thisWeek&pageSize=1'),
    fetchJson<{ total: number }>('/tasks?filter=completed&pageSize=1')
  ])

  return {
    nearestTask: nearest?.tasks[0] ?? null,
    incompleteCount: incomplete?.total ?? null,
    overdueCount: overdue?.total ?? null,
    dueSoonCount: dueSoon?.total ?? null,
    todayCount: today?.total ?? null,
    thisWeekCount: thisWeek?.total ?? null,
    completedCount: completed?.total ?? null
  }
}

/**
 * 1つの事実につき複数の言い回しを返す「候補生成関数」の一覧。
 * 条件を満たさない事実は空配列を返し、全体をまとめて1つのプールにする。
 * 言い回しの数が多い事実ほど選ばれやすくなるため、優先度の高いリマインド
 * (24時間以内の締切)は言い回しの種類を多めに用意している。
 */
const TASK_FACT_PHRASE_BUILDERS: ((facts: TaskFacts) => string[])[] = [
  // 24時間以内に締切のタスクがある時の念押しリマインド(他の事実より多めの言い回しで、選ばれやすくしている)
  (facts) => {
    if (!facts.dueSoonCount || !facts.nearestTask) return []
    const title = facts.nearestTask.title
    return [
      `24時間以内に締切のタスクがあるよ！タスクは${title}だよ`,
      `${title}の締切が24時間以内に迫ってるよ、気をつけて！`,
      `急いで！${title}がもうすぐ締切だよ`,
      `${title}、あと少しで締切だよ。忘れてない？`
    ]
  },
  (facts) => {
    if (!facts.nearestTask) return []
    const deadline = formatDeadline(facts.nearestTask.deadline)
    const title = facts.nearestTask.title
    return [
      `直近のタスクは${deadline}期限の${title}だよ`,
      `次の締切は${deadline}の${title}だよ、忘れずにね`
    ]
  },
  (facts) => {
    if (facts.incompleteCount === null) return []
    if (facts.incompleteCount === 0) return ['今はタスクが溜まってないよ、えらい！', 'タスクは全部片付いてるみたい！']
    return [`今タスク${facts.incompleteCount}個たまってるよ`, `未完了のタスクが${facts.incompleteCount}個あるよ`]
  },
  (facts) => {
    if (!facts.overdueCount) return []
    return [
      `期限切れのタスクが${facts.overdueCount}個あるよ、大変…`,
      `${facts.overdueCount}個のタスクが期限切れになってるよ、早めに確認して！`
    ]
  },
  (facts) => {
    if (!facts.todayCount) return []
    return [`今日締切のタスクが${facts.todayCount}個あるよ、がんばろう！`, `今日中に${facts.todayCount}個やることがあるよ`]
  },
  (facts) => {
    if (!facts.thisWeekCount) return []
    return [`今週締切のタスクが${facts.thisWeekCount}個あるよ`, `今週は${facts.thisWeekCount}個のタスクが待ってるよ`]
  },
  (facts) => {
    if (!facts.completedCount) return []
    return [`これまでに${facts.completedCount}個のタスクを終わらせたね、えらい！`]
  }
]

function collectTaskStatusPhrases(facts: TaskFacts): string[] {
  const phrases = TASK_FACT_PHRASE_BUILDERS.flatMap((build) => build(facts))
  // フェッチが全滅した等、言える事実が1つも無い場合のフォールバック
  return phrases.length > 0 ? phrases : ['タスク状況、確認できるといいんだけどな…']
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

export function useMascotChatter(
  showBubble: (
    message: string,
    options?: { durationMs?: number; variant?: 'default' | 'task' }
  ) => void,
  enabled: boolean
): void {
  // 最新のshowBubble/enabledをtimeoutの外から参照するためのref(依存配列を安定させる)
  const showBubbleRef = useRef(showBubble)
  showBubbleRef.current = showBubble
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled

  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>

    // タスク状況フェーズ(20秒間表示)→終わったら雑談フェーズへ
    const runTaskPhase = async (): Promise<void> => {
      if (!cancelled && enabledRef.current) {
        const facts = await fetchTaskFacts()
        if (!cancelled && enabledRef.current) {
          const message = pickRandom(collectTaskStatusPhrases(facts))
          showBubbleRef.current(message, { durationMs: TASK_PHASE_MS, variant: 'task' })
        }
      }
      if (!cancelled) timer = setTimeout(() => void runChatPhase(), TASK_PHASE_MS)
    }

    // 雑談フェーズ(10秒間表示)→終わったらタスク状況フェーズへ戻る
    const runChatPhase = async (): Promise<void> => {
      if (!cancelled && enabledRef.current) {
        showBubbleRef.current(pickRandom(FLOURISH_PHRASES), {
          durationMs: CHAT_PHASE_MS,
          variant: 'default'
        })
      }
      if (!cancelled) timer = setTimeout(() => void runTaskPhase(), CHAT_PHASE_MS)
    }

    void runTaskPhase()

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])
}
