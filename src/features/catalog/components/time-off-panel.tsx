import { isBefore, parseISO } from 'date-fns'
import { useSuspenseQuery } from '@tanstack/react-query'
import { MoreHorizontalIcon, PlaneIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { submitHandler, useAppForm, validateOnBlurThenChange } from '@/components/form'
import { FormError } from '@/components/form-error'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { FieldGroup } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { errorMessage } from '@/lib/api/errors'
import { formatRange } from '@/lib/format'
import {
  isLocalMidnight,
  localDateTimeToUtc,
  localDayEnd,
  localDayStart,
  localTimeZone,
  toLastLocalDay,
  toLocalDateTime,
  toLocalDay,
} from '@/lib/local-time'
import type { TimeOff } from '@/lib/types'
import { timeOffQueryOptions, upcomingFrom, useCreateTimeOff, useDeleteTimeOff, useUpdateTimeOff } from '../api'

/** The API's limit for one time-off entry. */
const MAX_DAYS = 90

interface TimeOffPanelProps {
  tenantId: string
  staffId: string
  canEdit: boolean
}

export function TimeOffPanel({ tenantId, staffId, canEdit }: TimeOffPanelProps) {
  const [showPast, setShowPast] = useState(false)
  const { data: entries } = useSuspenseQuery(
    timeOffQueryOptions(tenantId, staffId, showPast ? undefined : upcomingFrom()),
  )
  const [editing, setEditing] = useState<TimeOff | 'new' | null>(null)
  const [deleting, setDeleting] = useState<TimeOff | null>(null)
  const remove = useDeleteTimeOff(tenantId, staffId)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time off</CardTitle>
        <CardDescription>Leave, appointments, anything that blocks bookings for this calendar.</CardDescription>
        {canEdit ? (
          <CardAction>
            <Button size="sm" onClick={() => setEditing('new')}>
              <PlusIcon />
              Add time off
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-3">
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch checked={showPast} onCheckedChange={setShowPast} />
          Show past time off
        </label>
        {entries.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PlaneIcon />
              </EmptyMedia>
              <EmptyTitle>No {showPast ? '' : 'upcoming '}time off</EmptyTitle>
              <EmptyDescription>Time off removes those hours from what customers can book.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Reason</TableHead>
                <TableHead className="w-14">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell>{formatRange(entry.startsAt, entry.endsAt)}</TableCell>
                  <TableCell className="text-muted-foreground">{entry.reason || '—'}</TableCell>
                  <TableCell className="text-right">
                    {canEdit ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label="Time off actions">
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(entry)}>Edit</DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(entry)}>
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <p className="text-xs text-muted-foreground">Times are in your time zone ({localTimeZone()}).</p>
      </CardContent>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'Add time off' : 'Edit time off'}</DialogTitle>
            <DialogDescription>Up to {MAX_DAYS} days at a time.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <TimeOffForm
              tenantId={tenantId}
              staffId={staffId}
              entry={editing === 'new' ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this time off?"
        description={deleting ? `${formatRange(deleting.startsAt, deleting.endsAt)} becomes bookable again.` : ''}
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success('Time off deleted.')
              setDeleting(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </Card>
  )
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

const timeOffSchema = z
  .object({
    allDay: z.boolean(),
    firstDay: z.string(),
    lastDay: z.string(),
    startsAt: z.string(),
    endsAt: z.string(),
    reason: z.string().trim().max(500, 'Use at most 500 characters'),
  })
  .superRefine((v, ctx) => {
    if (v.allDay) {
      if (!DAY.test(v.firstDay)) ctx.addIssue({ code: 'custom', message: 'Pick a day', path: ['firstDay'] })
      if (!DAY.test(v.lastDay)) ctx.addIssue({ code: 'custom', message: 'Pick a day', path: ['lastDay'] })
      else if (v.lastDay < v.firstDay)
        ctx.addIssue({ code: 'custom', message: 'Can’t end before it starts', path: ['lastDay'] })
      return
    }
    if (!DATE_TIME.test(v.startsAt)) ctx.addIssue({ code: 'custom', message: 'Pick a start', path: ['startsAt'] })
    if (!DATE_TIME.test(v.endsAt)) ctx.addIssue({ code: 'custom', message: 'Pick an end', path: ['endsAt'] })
    else if (!isBefore(parseISO(v.startsAt), parseISO(v.endsAt)))
      ctx.addIssue({ code: 'custom', message: 'Must end after it starts', path: ['endsAt'] })
  })
type TimeOffValues = z.input<typeof timeOffSchema>

function defaults(entry: TimeOff | null): TimeOffValues {
  const allDay = entry ? isLocalMidnight(entry.startsAt) && isLocalMidnight(entry.endsAt) : true
  return {
    allDay,
    firstDay: entry ? toLocalDay(entry.startsAt) : '',
    lastDay: entry ? toLastLocalDay(entry.endsAt) : '',
    startsAt: entry ? toLocalDateTime(entry.startsAt) : '',
    endsAt: entry ? toLocalDateTime(entry.endsAt) : '',
    reason: entry?.reason ?? '',
  }
}

function TimeOffForm({
  tenantId,
  staffId,
  entry,
  onDone,
}: {
  tenantId: string
  staffId: string
  entry: TimeOff | null
  onDone: () => void
}) {
  const create = useCreateTimeOff(tenantId, staffId)
  const update = useUpdateTimeOff(tenantId, staffId)
  const mutation = entry ? update : create

  const form = useAppForm({
    defaultValues: defaults(entry),
    validationLogic: validateOnBlurThenChange(),
    validators: { onDynamic: timeOffSchema },
    onSubmit: async ({ value }) => {
      const body = {
        startsAt: value.allDay ? localDayStart(value.firstDay) : localDateTimeToUtc(value.startsAt),
        endsAt: value.allDay ? localDayEnd(value.lastDay) : localDateTimeToUtc(value.endsAt),
        reason: value.reason.trim() || null,
      }
      try {
        if (entry) await update.mutateAsync({ id: entry.id, ...body })
        else await create.mutateAsync(body)
        toast.success(entry ? 'Time off saved.' : 'Time off added.')
        onDone()
      } catch {
        // Shown by <FormError>.
      }
    },
  })

  return (
    <form onSubmit={submitHandler(form)} noValidate>
      <FieldGroup>
        <form.AppField name="allDay">
          {(field) => <field.SwitchField label="Whole days" description="Off from the start of the first day." />}
        </form.AppField>
        <form.Subscribe selector={(state) => state.values.allDay}>
          {(allDay) =>
            allDay ? (
              <div className="grid grid-cols-2 gap-4">
                <form.AppField
                  name="firstDay"
                  listeners={{
                    onChange: ({ value }) => {
                      const last = form.getFieldValue('lastDay')
                      if (!last || last < value) form.setFieldValue('lastDay', value)
                    },
                  }}
                >
                  {(field) => <field.TextField label="First day" type="date" />}
                </form.AppField>
                <form.AppField name="lastDay">
                  {(field) => <field.TextField label="Last day" type="date" />}
                </form.AppField>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <form.AppField name="startsAt">
                  {(field) => <field.TextField label="From" type="datetime-local" />}
                </form.AppField>
                <form.AppField name="endsAt">
                  {(field) => <field.TextField label="Until" type="datetime-local" />}
                </form.AppField>
              </div>
            )
          }
        </form.Subscribe>
        <form.AppField name="reason">
          {(field) => <field.TextField label="Reason (optional)" placeholder="Annual leave" />}
        </form.AppField>
        <FormError error={mutation.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <form.AppForm>
            <form.SubmitButton>{entry ? 'Save' : 'Add time off'}</form.SubmitButton>
          </form.AppForm>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
