import { ANALYSIS_TIME_ZONE } from '../prompts/assignmentAnalysisPrompt'

export const DEFAULT_DEADLINE_HOUR = 23
export const DEFAULT_DEADLINE_MINUTE = 59

interface CalendarDate {
  year: number
  month: number
  day: number
}

interface ClockTime {
  hour: number
  minute: number
}

const tokyoDateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: ANALYSIS_TIME_ZONE,
  calendar: 'gregory',
  numberingSystem: 'latn',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})

/**
 * Completes the date selected by Gemini. It intentionally does not search the
 * whole source document or choose between competing dates.
 */
export function normalizeDeadline(sourceText: string | null, now: Date): string | null {
  if (!sourceText || Number.isNaN(now.getTime())) return null

  const normalized = sourceText.normalize('NFKC')
  const parsedDate = parseDate(normalized, now)
  if (!parsedDate) return null
  const parsedTime = parseTime(normalized)
  if (parsedTime === 'invalid') return null
  const time = parsedTime ?? {
    hour: DEFAULT_DEADLINE_HOUR,
    minute: DEFAULT_DEADLINE_MINUTE
  }

  return `${pad(parsedDate.year, 4)}-${pad(parsedDate.month)}-${pad(parsedDate.day)}` +
    `T${pad(time.hour)}:${pad(time.minute)}:00+09:00`
}

function parseDate(source: string, now: Date): CalendarDate | null {
  const japanese = source.match(/(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
  if (japanese) {
    return resolveDate(
      japanese[1] ? Number(japanese[1]) : null,
      Number(japanese[2]),
      Number(japanese[3]),
      now
    )
  }

  const complete = source.match(/(\d{4})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(\d{1,2})(?!\d)/)
  if (complete) {
    return resolveDate(Number(complete[1]), Number(complete[2]), Number(complete[3]), now)
  }

  const monthDay = source.match(/(?:^|[^\d])(\d{1,2})\s*[/.\-]\s*(\d{1,2})(?!\d)/)
  if (!monthDay) return null
  return resolveDate(null, Number(monthDay[1]), Number(monthDay[2]), now)
}

function resolveDate(
  explicitYear: number | null,
  month: number,
  day: number,
  now: Date
): CalendarDate | null {
  if (explicitYear !== null) {
    return isValidDate(explicitYear, month, day) ? { year: explicitYear, month, day } : null
  }

  const reference = tokyoCalendarDate(now)
  const referenceValue = calendarValue(reference.year, reference.month, reference.day)
  const candidates = [reference.year - 1, reference.year, reference.year + 1]
    .filter((year) => isValidDate(year, month, day))
    .map((year) => ({
      year,
      distance: Math.abs(calendarValue(year, month, day) - referenceValue),
      tieRank: year === reference.year ? 0 : year < reference.year ? 1 : 2
    }))
    .sort((a, b) => a.distance - b.distance || a.tieRank - b.tieRank)

  return candidates[0] ? { year: candidates[0].year, month, day } : null
}

function parseTime(source: string): ClockTime | null | 'invalid' {
  const colon = source.match(/(\d{1,2})\s*:\s*(\d{1,2})(?!\d)/)
  if (colon) return validTime(Number(colon[1]), Number(colon[2]))

  const japanese = source.match(/(\d{1,2})\s*時(?:\s*(\d{1,2})\s*分)?/)
  if (japanese) return validTime(Number(japanese[1]), japanese[2] ? Number(japanese[2]) : 0)
  return null
}

function validTime(hour: number, minute: number): ClockTime | 'invalid' {
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return 'invalid'
  return { hour, minute }
}

function tokyoCalendarDate(value: Date): CalendarDate {
  const parts = Object.fromEntries(
    tokyoDateFormatter
      .formatToParts(value)
      .filter((part) => part.type === 'year' || part.type === 'month' || part.type === 'day')
      .map((part) => [part.type, Number(part.value)])
  )
  return { year: parts.year, month: parts.month, day: parts.day }
}

function isValidDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 1 || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function calendarValue(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day)
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0')
}
