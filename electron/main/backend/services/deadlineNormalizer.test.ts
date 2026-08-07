// @vitest-environment node

import { describe, expect, it } from 'vitest'
import { normalizeDeadline } from './deadlineNormalizer'

const AUGUST_NOW = new Date('2026-08-07T03:00:00.000Z')

describe('deadline normalizer', () => {
  it.each([
    ['8月8日 23:59', '2026-08-08T23:59:00+09:00'],
    ['締め切り：8月8日 23:59', '2026-08-08T23:59:00+09:00'],
    ['納期：8/11 17:00', '2026-08-11T17:00:00+09:00'],
    ['締切：8月8日', '2026-08-08T23:59:00+09:00'],
    ['提出期限：８／８', '2026-08-08T23:59:00+09:00'],
    ['提出期限：２０２６／０８／０８ ２３：５９', '2026-08-08T23:59:00+09:00'],
    ['8月8日（金）', '2026-08-08T23:59:00+09:00'],
    ['8/6', '2026-08-06T23:59:00+09:00'],
    ['8/8 17:00', '2026-08-08T17:00:00+09:00'],
    ['8/8 0:00', '2026-08-08T00:00:00+09:00'],
    ['8月8日 17時', '2026-08-08T17:00:00+09:00'],
    ['8月8日23時59分', '2026-08-08T23:59:00+09:00'],
    ['2026-08-08', '2026-08-08T23:59:00+09:00'],
    ['2026.08.08 23:59', '2026-08-08T23:59:00+09:00'],
    ['2026年8月8日 17時', '2026-08-08T17:00:00+09:00'],
    ['８／１１ １７：００', '2026-08-11T17:00:00+09:00'],
    ['２０２６年８月８日 ２３時５９分', '2026-08-08T23:59:00+09:00']
  ])('normalizes %s', (source, expected) => {
    expect(normalizeDeadline(source, AUGUST_NOW)).toBe(expected)
  })

  it('uses the nearest calendar year around New Year without forcing a future date', () => {
    expect(normalizeDeadline('1/5', new Date('2026-12-28T03:00:00.000Z')))
      .toBe('2027-01-05T23:59:00+09:00')
    expect(normalizeDeadline('12/20', new Date('2027-01-05T03:00:00.000Z')))
      .toBe('2026-12-20T23:59:00+09:00')
  })

  it('never overwrites an explicit year', () => {
    expect(normalizeDeadline('2025/8/8', AUGUST_NOW)).toBe('2025-08-08T23:59:00+09:00')
  })

  it.each([
    '締切 23:59', '2/30', '13/1', '8月', '8日', '8月上旬', '次回授業まで',
    '後日', 'なるべく早く', '2026/8/8 24:00'
  ])('returns null for unresolved or invalid source %s', (source) => {
    expect(normalizeDeadline(source, AUGUST_NOW)).toBeNull()
  })

  it('does not mutate the original source string while normalizing NFKC variants', () => {
    const source = '提出期限：８／１１ １７：００'
    expect(normalizeDeadline(source, AUGUST_NOW)).toBe('2026-08-11T17:00:00+09:00')
    expect(source).toBe('提出期限：８／１１ １７：００')
  })
})
