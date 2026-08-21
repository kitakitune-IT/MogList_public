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
 *   未完了/期限切れ/24時間以内/今日/今週締切・完了数)からランダムに1つ選んで話す。
 *   ただし24時間以内に締切のタスクがある時は、そのタスク名を含む念押しリマインドを
 *   タスク状況フェーズの半分の確率で選ぶ(全コメントのおよそ4回に1回)。
 *   言い回しの数で頻度が決まらないよう、割合は`URGENT_REMINDER_RATE`で明示している
 * - 雑談フェーズでは、タスクと関係ない固定の一言(「なでてー」等)を1つ話す
 * - `enabled`がfalseの間(メニュー操作中・ドラッグ中・解析中など)はそのフェーズを
 *   スキップする(何も言わない)が、サイクルの時間配分そのものは崩さない
 * - タスク状況フェーズは、選ばれた言い回しの緊急度に応じて色を変える:
 *   締切24時間以内でまだ間に合うタスクの念押しだけ`variant: 'urgent'`(赤系)、
 *   期限切れ・24時間より先の締切など「これからやる必要がある話」は`variant: 'notice'`
 *   (ピンク系)、完了数の報告など急かす必要のない話は`variant: 'default'`(通常の白)。
 *   雑談フェーズも`variant: 'default'`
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

export interface TaskFacts {
  /** これから来る締切のうち一番近いもの(期限切れは含まない)。無ければnull */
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
    // 「次の締切」はこれから来る締切のこと。`incomplete`だと期限切れが先頭に来てしまうため、
    // 期限切れを含まない`upcoming`から締切の近い順に1件だけ取る
    fetchJson<{ tasks: { title: string; deadline: string }[] }>(
      '/tasks?filter=upcoming&sort=deadlineAsc&pageSize=1'
    ),
    // 「未完了◯個」は画面のサイドバーの「未完了」バッジと同じ数にしたいので、
    // 期限切れを含まない`upcoming`を使う(期限切れは専用の言い回しで別に伝える)
    fetchJson<{ total: number }>('/tasks?filter=upcoming&pageSize=1'),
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

type TaskPhraseVariant = 'urgent' | 'notice' | 'default'

interface TaskPhrase {
  message: string
  variant: TaskPhraseVariant
}

/**
 * 1つの事実につき複数の言い回しを返す「候補生成関数」の一覧。
 * 条件を満たさない事実は空配列を返し、全体をまとめて1つのプールにする。
 * 24時間以内のリマインドが選ばれる頻度は、言い回しの数ではなく
 * `URGENT_REMINDER_RATE`で明示的に決めている(下の`pickTaskPhrase`を参照)。
 * 吹き出しの色は言い回しごとに持たせる:
 * - `urgent`(赤系): 締切24時間以内でまだ間に合うリマインド
 * - `notice`(ピンク系): 期限切れ・24時間より先の締切など、これからやる必要がある話
 * - `default`(通常の白): 完了数など、急かす必要のない報告
 */
const TASK_FACT_PHRASE_BUILDERS: ((facts: TaskFacts) => TaskPhrase[])[] = [
  // 24時間以内に締切のタスクがある時の念押しリマインド
  (facts) => {
    if (!facts.dueSoonCount || !facts.nearestTask) return []
    const title = facts.nearestTask.title
    return [
      `24時間以内に締切のタスクがあるよ！タスクは${title}だよ`,
      `${title}の締切が24時間以内に迫ってるよ、気をつけて！`,
      `急いで！${title}がもうすぐ締切だよ`,
      `${title}、あと少しで締切だよ。忘れてない？`
    ].map((message) => ({ message, variant: 'urgent' }))
  },
  (facts) => {
    if (!facts.nearestTask) return []
    const deadline = formatDeadline(facts.nearestTask.deadline)
    const title = facts.nearestTask.title
    return [
      `直近のタスクは${deadline}期限の${title}だよ`,
      `次の締切は${deadline}の${title}だよ、忘れずにね`
    ].map((message) => ({ message, variant: 'notice' }))
  },
  (facts) => {
    if (facts.incompleteCount === null) return []
    const messages =
      facts.incompleteCount === 0
        ? ['今はタスクが溜まってないよ、えらい！', 'タスクは全部片付いてるみたい！']
        : [`今タスク${facts.incompleteCount}個たまってるよ`, `未完了のタスクが${facts.incompleteCount}個あるよ`]
    return messages.map((message) => ({ message, variant: 'notice' }))
  },
  (facts) => {
    if (!facts.overdueCount) return []
    return [
      `期限切れのタスクが${facts.overdueCount}個あるよ、大変…`,
      `${facts.overdueCount}個のタスクが期限切れになってるよ、早めに確認して！`
    ].map((message) => ({ message, variant: 'notice' }))
  },
  (facts) => {
    if (!facts.todayCount) return []
    return [`今日締切のタスクが${facts.todayCount}個あるよ、がんばろう！`, `今日中に${facts.todayCount}個やることがあるよ`].map(
      (message) => ({ message, variant: 'notice' })
    )
  },
  (facts) => {
    if (!facts.thisWeekCount) return []
    return [`今週締切のタスクが${facts.thisWeekCount}個あるよ`, `今週は${facts.thisWeekCount}個のタスクが待ってるよ`].map(
      (message) => ({ message, variant: 'notice' })
    )
  },
  (facts) => {
    if (!facts.completedCount) return []
    // 終わった話で急かす必要は無いので、この1つだけ通常の白い吹き出しにする
    return [{ message: `これまでに${facts.completedCount}個のタスクを終わらせたね、えらい！`, variant: 'default' }]
  }
]

function collectTaskStatusPhrases(facts: TaskFacts): TaskPhrase[] {
  const phrases = TASK_FACT_PHRASE_BUILDERS.flatMap((build) => build(facts))
  // フェッチが全滅した等、言える事実が1つも無い場合のフォールバック
  return phrases.length > 0 ? phrases : [{ message: 'タスク状況、確認できるといいんだけどな…', variant: 'notice' }]
}

/**
 * 締切24時間以内のタスクがある時に、タスク状況フェーズで念押しリマインドを選ぶ確率。
 * もぐたのセリフは「タスク状況→雑談」の交互に出るため、タスク状況フェーズの半分を
 * リマインドにすると、全コメントのおよそ4回に1回がリマインドになる。
 */
const URGENT_REMINDER_RATE = 0.5

/**
 * タスク状況フェーズで実際に話す言い回しを1つ選ぶ。
 * 24時間以内のタスクがある時は、候補数に左右されず`URGENT_REMINDER_RATE`の割合で
 * 念押しリマインドを選ぶ(以前は言い回しの数だけで頻度が決まっており、
 * 他の事実が増えるほどリマインドが埋もれてしまっていた)。
 */
export function pickTaskPhrase(facts: TaskFacts): TaskPhrase {
  const phrases = collectTaskStatusPhrases(facts)
  const urgent = phrases.filter((phrase) => phrase.variant === 'urgent')
  const rest = phrases.filter((phrase) => phrase.variant !== 'urgent')

  if (urgent.length > 0 && (rest.length === 0 || Math.random() < URGENT_REMINDER_RATE)) {
    return pickRandom(urgent)
  }
  return pickRandom(rest.length > 0 ? rest : phrases)
}

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

export function useMascotChatter(
  showBubble: (
    message: string,
    options?: { durationMs?: number; variant?: 'default' | 'urgent' | 'notice' }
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
          const phrase = pickTaskPhrase(facts)
          showBubbleRef.current(phrase.message, { durationMs: TASK_PHASE_MS, variant: phrase.variant })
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
