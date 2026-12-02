import { format, parseISO } from 'date-fns'
import { minutesInHour } from 'date-fns/constants'
import { enIN } from 'date-fns/locale'
import { isLocalMidnight, localDayStart, toLastLocalDay, toLocalDay } from './local-time'

/**
 * The API stores and returns UTC only; the browser owns conversion to local
 * time (backend docs/roadmap.md, "Local-time bugs"). Formatting is date-fns
 * with the `en-IN` locale: "26 Jan 2026", "26 Jan 2026, 2:00 pm".
 */
const DATE = 'd MMM yyyy'
const TIME = 'h:mm aaa'
const options = { locale: enIN }

export const formatDate = (iso: string): string => format(parseISO(iso), DATE, options)

export const formatDateTime = (iso: string): string => format(parseISO(iso), `${DATE}, ${TIME}`, options)

/**
 * A UTC range `[startsAt, endsAt)` in local time. Whole local days read as
 * dates ("26 Jan 2026", "24 Dec 2026 – 1 Jan 2027"); anything else with times.
 */
export function formatRange(startsAt: string, endsAt: string): string {
  if (isLocalMidnight(startsAt) && isLocalMidnight(endsAt)) {
    const first = localDayStart(toLocalDay(startsAt))
    const last = localDayStart(toLastLocalDay(endsAt))
    return first === last ? formatDate(first) : `${formatDate(first)} – ${formatDate(last)}`
  }
  if (toLocalDay(startsAt) === toLocalDay(endsAt)) {
    return `${formatDateTime(startsAt)} – ${format(parseISO(endsAt), TIME, options)}`
  }
  return `${formatDateTime(startsAt)} – ${formatDateTime(endsAt)}`
}

/** `45` → "45 min", `90` → "1 h 30 min". */
export function formatMinutes(minutes: number): string {
  const h = Math.floor(minutes / minutesInHour)
  const m = minutes % minutesInHour
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

/** "+919876543210" → "+91 98765 43210". */
export function formatPhone(e164: string | null | undefined): string {
  if (!e164) return ''
  const match = /^\+91(\d{5})(\d{5})$/.exec(e164)
  return match ? `+91 ${match[1]} ${match[2]}` : e164
}

/** "Asha Patel" → "AP". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? ''
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : ''
  return (first + last).toUpperCase() || '?'
}

/** The public booking page of a business. */
export const publicPagePath = (slug: string) => `/b/${slug}`
