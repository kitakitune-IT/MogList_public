/**
 * このファイルは何をするファイルか:
 * もぐたがタスク状況フェーズで話す言い回しの「選ばれ方」を確認するテストです。
 *
 * このファイルの中でやっていること:
 * - 締切24時間以内のタスクがある時、念押しリマインドが全コメントのおよそ4回に1回
 *   (タスク状況フェーズの半分)の割合で選ばれることを確認する
 * - 24時間以内のタスクが無い時は、リマインドが一切出ないことを確認する
 * - 完了数の報告だけ通常の白い吹き出しになることを確認する
 */

import { afterEach, describe, expect, it, vi } from 'vitest'
import { pickTaskPhrase, type TaskFacts } from './useMascotChatter'

const baseFacts: TaskFacts = {
  nearestTask: { title: 'レポート課題', deadline: '2026-08-23T23:59:00+09:00' },
  incompleteCount: 3,
  overdueCount: 1,
  dueSoonCount: 0,
  todayCount: 1,
  thisWeekCount: 2,
  completedCount: 13
}

afterEach(() => vi.restoreAllMocks())

describe('pickTaskPhrase', () => {
  it('picks the 24-hour reminder for about half of the task-status phrases', () => {
    const facts: TaskFacts = { ...baseFacts, dueSoonCount: 1 }
    // Math.randomを一様に振って、リマインドが選ばれる割合を数える
    let counter = 0
    vi.spyOn(Math, 'random').mockImplementation(() => (counter++ % 100) / 100)

    const picks = Array.from({ length: 1000 }, () => pickTaskPhrase(facts))
    const urgentRatio = picks.filter((phrase) => phrase.variant === 'urgent').length / picks.length

    // タスク状況フェーズの約半分 = 全コメントの約4回に1回
    expect(urgentRatio).toBeGreaterThan(0.4)
    expect(urgentRatio).toBeLessThan(0.6)
  })

  it('keeps the reminder frequency even when many other facts are available', () => {
    // 以前は言い回しの数だけで頻度が決まっていたため、他の事実が増えるほど
    // リマインドが埋もれていた。事実を減らしても割合が保たれることを確認する
    const sparse: TaskFacts = {
      nearestTask: baseFacts.nearestTask,
      incompleteCount: 1,
      overdueCount: 0,
      dueSoonCount: 1,
      todayCount: 0,
      thisWeekCount: 0,
      completedCount: 0
    }
    let counter = 0
    vi.spyOn(Math, 'random').mockImplementation(() => (counter++ % 100) / 100)

    const picks = Array.from({ length: 1000 }, () => pickTaskPhrase(sparse))
    const urgentRatio = picks.filter((phrase) => phrase.variant === 'urgent').length / picks.length

    expect(urgentRatio).toBeGreaterThan(0.4)
    expect(urgentRatio).toBeLessThan(0.6)
  })

  it('never mentions the 24-hour reminder when nothing is due that soon', () => {
    let counter = 0
    vi.spyOn(Math, 'random').mockImplementation(() => (counter++ % 100) / 100)

    const picks = Array.from({ length: 200 }, () => pickTaskPhrase(baseFacts))

    expect(picks.some((phrase) => phrase.variant === 'urgent')).toBe(false)
    expect(picks.some((phrase) => phrase.message.includes('24時間以内'))).toBe(false)
  })

  it('reports the completed count in the plain white bubble', () => {
    const completedOnly: TaskFacts = {
      nearestTask: null,
      incompleteCount: null,
      overdueCount: 0,
      dueSoonCount: 0,
      todayCount: 0,
      thisWeekCount: 0,
      completedCount: 13
    }

    const phrase = pickTaskPhrase(completedOnly)

    expect(phrase.message).toBe('これまでに13個のタスクを終わらせたね、えらい！')
    expect(phrase.variant).toBe('default')
  })
})
