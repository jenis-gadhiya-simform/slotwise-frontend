import { UTCDate } from '@date-fns/utc'
import {
  addDays,
  addMinutes,
  format,
  getHours,
  getISODay,
  getMinutes,
  isEqual,
  parseISO,
  set,
  startOfDay,
  startOfISOWeek,
  subMilliseconds,
} from 'date-fns'
import { minutesInDay, minutesInHour } from 'date-fns/constants'
import type { WorkingHoursRow } from '@/lib/types'

/**
 * The API is UTC-only (F05): working hours are a UTC weekday + UTC `HH:MM`
 * + duration, and days are sent as UTC ranges. The browser owns every
 * conversion, in its own time zone; nothing here sends a time zone.
 *
 * date-fns works in the browser's local time on plain `Date`s, and in UTC on
 * `UTCDate` (`@date-fns/utc`). No hand-written millisecond maths.
 */

export const MINUTES_PER_DAY = minutesInDay

/** ISO weekday numbers in display order. */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const
export const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
}

/** The browser's time zone, for labels only ("Asia/Kolkata"). */
export const localTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone

/** `"09:30"` → `570`. */
export function parseHhmm(value: string): number {
  const [h = '0', m = '0'] = value.split(':')
  return Number(h) * minutesInHour + Number(m)
}

/** `570` → `"09:30"` (wraps at 24 h). */
export function formatHhmm(minutes: number): string {
  const m = ((minutes % minutesInDay) + minutesInDay) % minutesInDay
  return `${String(Math.floor(m / minutesInHour)).padStart(2, '0')}:${String(m % minutesInHour).padStart(2, '0')}`
}

/** A shift as the person sees it: local weekday, local start and length. */
export interface LocalShift {
  weekday: number
  startMin: number
  durationMin: number
}

/**
 * Local "Mon 09:00, 8 h" → `{ weekday, startTime, durationMin }` in UTC, at
 * this week's offset. The wall-clock time is set (not added), so a DST
 * change earlier in the week doesn't shift it.
 */
export function shiftToUtc(shift: LocalShift): { weekday: number; startTime: string; durationMin: number } {
  const day = addDays(startOfISOWeek(new Date()), shift.weekday - 1)
  const start = set(day, {
    hours: Math.floor(shift.startMin / minutesInHour),
    minutes: shift.startMin % minutesInHour,
    seconds: 0,
    milliseconds: 0,
  })
  const utc = new UTCDate(start)
  return { weekday: getISODay(utc), startTime: format(utc, 'HH:mm'), durationMin: shift.durationMin }
}

/** A UTC row → the local weekday and start it falls on this week. */
export function rowToLocal(row: Pick<WorkingHoursRow, 'weekday' | 'startTime' | 'durationMin'>): LocalShift {
  const utcStart = addMinutes(addDays(startOfISOWeek(new UTCDate()), row.weekday - 1), parseHhmm(row.startTime))
  const local = new Date(utcStart.getTime())
  return {
    weekday: getISODay(local),
    startMin: getHours(local) * minutesInHour + getMinutes(local),
    durationMin: row.durationMin,
  }
}

/** Length of a local `start → end` shift; an end at or before the start is the next day. */
export function shiftDuration(startMin: number, endMin: number): number {
  return (endMin - startMin + minutesInDay) % minutesInDay || minutesInDay
}

/** `"09:00 – 17:00"`, or `"22:00 – 01:00 (next day)"`. */
export function formatShift(shift: LocalShift): string {
  const end = shift.startMin + shift.durationMin
  const nextDay = end > minutesInDay ? ' (next day)' : ''
  return `${formatHhmm(shift.startMin)} – ${end === minutesInDay ? '24:00' : formatHhmm(end)}${nextDay}`
}

// ---------------------------------------------------------------------------
// Days and instants. `parseISO` reads a string without an offset
// ("2026-01-26", "2026-01-26T09:30") as local time.
// ---------------------------------------------------------------------------

const DAY_FORMAT = 'yyyy-MM-dd'
const DATE_TIME_FORMAT = "yyyy-MM-dd'T'HH:mm"

/** A local calendar day `"2026-01-26"` → its local midnight, as a UTC ISO string. */
export const localDayStart = (day: string): string => parseISO(day).toISOString()

/** The local midnight *after* `day`: the exclusive end of a day range. */
export const localDayEnd = (day: string): string => addDays(parseISO(day), 1).toISOString()

/** A UTC instant → the local day it falls on, `"2026-01-26"` (for `<input type="date">`). */
export const toLocalDay = (iso: string): string => format(parseISO(iso), DAY_FORMAT)

/** The last local day of an exclusive range end (`[…, end)`). */
export const toLastLocalDay = (endIso: string): string => format(subMilliseconds(parseISO(endIso), 1), DAY_FORMAT)

/** A UTC instant → `"2026-01-26T09:30"` (for `<input type="datetime-local">`). */
export const toLocalDateTime = (iso: string): string => format(parseISO(iso), DATE_TIME_FORMAT)

/** `"2026-01-26T09:30"` (local, from an input) → UTC ISO string. */
export const localDateTimeToUtc = (value: string): string => parseISO(value).toISOString()

/** Whether an instant is exactly local midnight. */
export function isLocalMidnight(iso: string): boolean {
  const date = parseISO(iso)
  return isEqual(date, startOfDay(date))
}

/** Today's local day, `"2026-12-02"`. */
export const todayLocalDay = (): string => format(new Date(), DAY_FORMAT)
