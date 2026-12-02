import { CopyIcon, PlusIcon, Trash2Icon } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FormError } from '@/components/form-error'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { formatDate } from '@/lib/format'
import {
  formatHhmm,
  formatShift,
  localTimeZone,
  MINUTES_PER_DAY,
  parseHhmm,
  rowToLocal,
  shiftDuration,
  shiftToUtc,
  WEEKDAY_LABELS,
  WEEKDAYS,
} from '@/lib/local-time'
import type { WorkingHoursRow } from '@/lib/types'
import { useReplaceWorkingHours, type WorkingHoursInput } from '../api'

/** One shift as edited: local `HH:MM` start and end (end ≤ start = next day). */
interface DraftShift {
  key: string
  start: string
  end: string
}
type Draft = Record<number, DraftShift[]>

const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY
let nextKey = 0
const newShift = (start = '09:00', end = '17:00'): DraftShift => ({ key: `s${nextKey++}`, start, end })

/** Rows with a validity period ("seasonal") aren't edited here; they're kept as they are. */
const isSeasonal = (row: WorkingHoursRow) => row.validFrom !== null || row.validTo !== null

function toDraft(rows: WorkingHoursRow[]): Draft {
  const draft: Draft = Object.fromEntries(WEEKDAYS.map((d) => [d, [] as DraftShift[]]))
  for (const row of rows.filter((r) => !isSeasonal(r))) {
    const shift = rowToLocal(row)
    draft[shift.weekday]?.push(newShift(formatHhmm(shift.startMin), formatHhmm(shift.startMin + shift.durationMin)))
  }
  for (const day of WEEKDAYS) draft[day]?.sort((a, b) => a.start.localeCompare(b.start))
  return draft
}

const draftShifts = (draft: Draft) =>
  WEEKDAYS.flatMap((weekday) =>
    (draft[weekday] ?? []).map((s) => {
      const startMin = parseHhmm(s.start)
      return { weekday, startMin, durationMin: shiftDuration(startMin, parseHhmm(s.end)) }
    }),
  )

/** The same overlap rule as the API, on local minutes of the week (wrapping Sunday → Monday). */
function findOverlap(draft: Draft): string | null {
  const shifts = draftShifts(draft)
  for (let i = 0; i < shifts.length; i++) {
    for (let j = i + 1; j < shifts.length; j++) {
      const a = shifts[i]!
      const b = shifts[j]!
      const aStart = (a.weekday - 1) * MINUTES_PER_DAY + a.startMin
      const bStart = (b.weekday - 1) * MINUTES_PER_DAY + b.startMin
      const bAfterA = (((bStart - aStart) % MINUTES_PER_WEEK) + MINUTES_PER_WEEK) % MINUTES_PER_WEEK
      const aAfterB = (MINUTES_PER_WEEK - bAfterA) % MINUTES_PER_WEEK
      if (bAfterA < a.durationMin || aAfterB < b.durationMin) {
        return a.weekday === b.weekday
          ? `Two shifts on ${WEEKDAY_LABELS[a.weekday]} overlap.`
          : `A ${WEEKDAY_LABELS[a.weekday]} shift runs into ${WEEKDAY_LABELS[b.weekday]}’s.`
      }
    }
  }
  return null
}

const serialize = (draft: Draft) =>
  JSON.stringify(WEEKDAYS.map((d) => (draft[d] ?? []).map((s) => [s.start, s.end])))

interface WorkingHoursEditorProps {
  tenantId: string
  staffId: string
  rows: WorkingHoursRow[]
  canEdit: boolean
}

/**
 * The week in the browser's local time. Saving converts each shift to a UTC
 * weekday + `HH:MM` + duration and replaces the whole week (`PUT`); a shift
 * that ends after midnight is one row, wherever UTC midnight falls.
 */
export function WorkingHoursEditor({ tenantId, staffId, rows, canEdit }: WorkingHoursEditorProps) {
  const initial = useMemo(() => toDraft(rows), [rows])
  const seasonal = rows.filter(isSeasonal)
  const [draft, setDraft] = useState<Draft>(initial)
  const replace = useReplaceWorkingHours(tenantId, staffId)
  const dirty = serialize(draft) !== serialize(initial)
  const overlap = findOverlap(draft)

  if (!canEdit) return <WorkingHoursSummary rows={rows} />

  const setDay = (weekday: number, shifts: DraftShift[]) => setDraft((d) => ({ ...d, [weekday]: shifts }))
  const updateShift = (weekday: number, key: string, patch: Partial<DraftShift>) =>
    setDay(
      weekday,
      (draft[weekday] ?? []).map((s) => (s.key === key ? { ...s, ...patch } : s)),
    )

  const copyMondayToWeekdays = () =>
    setDraft((d) => {
      const monday = d[1] ?? []
      const next = { ...d }
      for (const day of [2, 3, 4, 5]) next[day] = monday.map((s) => newShift(s.start, s.end))
      return next
    })

  const save = () => {
    const body: WorkingHoursInput[] = [
      ...draftShifts(draft).map((shift) => ({ ...shiftToUtc(shift), validFrom: null, validTo: null })),
      ...seasonal.map(({ id: _id, ...row }) => row),
    ]
    replace.mutate(body, {
      onSuccess: (data) => {
        setDraft(toDraft(data.items))
        toast.success('Working hours saved.')
      },
    })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Weekly hours</CardTitle>
        <CardDescription>
          In your time zone ({localTimeZone()}). A shift that ends at or before it starts runs past midnight.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-1">
        {WEEKDAYS.map((weekday) => {
          const shifts = draft[weekday] ?? []
          const open = shifts.length > 0
          return (
            <div key={weekday} className="grid gap-3 border-b py-3 last:border-b-0 sm:grid-cols-[10rem_1fr]">
              <div className="flex items-center gap-3">
                <Switch
                  checked={open}
                  onCheckedChange={(checked) => setDay(weekday, checked ? [newShift()] : [])}
                  aria-label={`Works on ${WEEKDAY_LABELS[weekday]}`}
                />
                <span className="text-sm font-medium">{WEEKDAY_LABELS[weekday]}</span>
              </div>
              {open ? (
                <div className="grid gap-2">
                  {shifts.map((shift) => {
                    const crosses = parseHhmm(shift.end) <= parseHhmm(shift.start)
                    return (
                      <div key={shift.key} className="flex flex-wrap items-center gap-2">
                        <Input
                          type="time"
                          value={shift.start}
                          onChange={(e) => updateShift(weekday, shift.key, { start: e.target.value })}
                          className="w-32"
                          aria-label={`${WEEKDAY_LABELS[weekday]} start`}
                          required
                        />
                        <span className="text-muted-foreground">–</span>
                        <Input
                          type="time"
                          value={shift.end}
                          onChange={(e) => updateShift(weekday, shift.key, { end: e.target.value })}
                          className="w-32"
                          aria-label={`${WEEKDAY_LABELS[weekday]} end`}
                          required
                        />
                        {crosses ? <span className="text-xs text-muted-foreground">next day</span> : null}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setDay(weekday, shifts.filter((s) => s.key !== shift.key))}
                          aria-label="Remove these hours"
                        >
                          <Trash2Icon />
                        </Button>
                      </div>
                    )
                  })}
                  <div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        const last = shifts.at(-1)
                        const start = last ? last.end : '09:00'
                        setDay(weekday, [...shifts, newShift(start, formatHhmm(parseHhmm(start) + 60))])
                      }}
                    >
                      <PlusIcon />
                      Add hours
                    </Button>
                  </div>
                </div>
              ) : (
                <span className="self-center text-sm text-muted-foreground">Closed</span>
              )}
            </div>
          )
        })}

        {seasonal.length > 0 ? (
          <Alert className="mt-3">
            <AlertDescription>
              {seasonal.length === 1 ? 'One dated entry' : `${seasonal.length} dated entries`} (with a start or end
              date) also apply and are kept when you save.
            </AlertDescription>
          </Alert>
        ) : null}
        {overlap ? (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {overlap}
          </p>
        ) : null}
        <div className="mt-3">
          <FormError error={replace.error} />
        </div>
      </CardContent>
      <CardFooter className="flex flex-wrap justify-between gap-2">
        <Button variant="outline" size="sm" onClick={copyMondayToWeekdays} disabled={(draft[1] ?? []).length === 0}>
          <CopyIcon />
          Copy Monday to Tue–Fri
        </Button>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => setDraft(initial)} disabled={!dirty || replace.isPending}>
            Reset
          </Button>
          <Button onClick={save} disabled={!dirty || overlap !== null || replace.isPending}>
            {replace.isPending ? <Spinner /> : null}
            Save hours
          </Button>
        </div>
      </CardFooter>
    </Card>
  )
}

/** Read-only week, in local time. */
function WorkingHoursSummary({ rows }: { rows: WorkingHoursRow[] }) {
  const byDay = new Map<number, { label: string; note?: string }[]>()
  for (const row of rows) {
    const shift = rowToLocal(row)
    const note = row.validFrom
      ? `from ${formatDate(row.validFrom)}${row.validTo ? ` to ${formatDate(row.validTo)}` : ''}`
      : row.validTo
        ? `until ${formatDate(row.validTo)}`
        : undefined
    byDay.set(shift.weekday, [...(byDay.get(shift.weekday) ?? []), { label: formatShift(shift), note }])
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>Weekly hours</CardTitle>
        <CardDescription>In your time zone ({localTimeZone()}).</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-2 text-sm">
          {WEEKDAYS.map((weekday) => {
            const shifts = (byDay.get(weekday) ?? []).sort((a, b) => a.label.localeCompare(b.label))
            return (
              <div key={weekday} className="grid grid-cols-[8rem_1fr] gap-2">
                <dt className="font-medium">{WEEKDAY_LABELS[weekday]}</dt>
                <dd className={shifts.length ? '' : 'text-muted-foreground'}>
                  {shifts.length
                    ? shifts.map((s) => (
                        <span key={s.label + s.note} className="block">
                          {s.label}
                          {s.note ? <span className="text-muted-foreground"> · {s.note}</span> : null}
                        </span>
                      ))
                    : 'Closed'}
                </dd>
              </div>
            )
          })}
        </dl>
      </CardContent>
    </Card>
  )
}
