import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { CalendarOffIcon, MoreHorizontalIcon, PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { z } from 'zod'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { submitHandler, useAppForm, validateOnBlurThenChange } from '@/components/form'
import { FormError } from '@/components/form-error'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMembership } from '@/features/business/use-membership'
import {
  holidaysQueryOptions,
  upcomingFrom,
  useCreateHoliday,
  useDeleteHoliday,
  useUpdateHoliday,
} from '@/features/catalog/api'
import { errorMessage } from '@/lib/api/errors'
import { formatRange } from '@/lib/format'
import {
  localDayEnd,
  localDayStart,
  localTimeZone,
  toLastLocalDay,
  toLocalDay,
} from '@/lib/local-time'
import { can } from '@/lib/permissions'
import type { Holiday } from '@/lib/types'

/**
 * Business-wide closures (F05). People pick local days; the API stores the
 * UTC range from local midnight to the local midnight after the last day.
 */
export const Route = createFileRoute('/app/$slug/holidays')({
  validateSearch: z.object({ show: z.enum(['upcoming', 'all']).default('upcoming').catch('upcoming') }),
  loaderDeps: ({ search }) => ({ show: search.show }),
  loader: ({ context: { queryClient, membership }, deps }) =>
    queryClient.ensureQueryData(holidaysQueryOptions(membership.tenantId, fromFor(deps.show))),
  head: () => ({ meta: [{ title: 'Holidays · SlotWise' }] }),
  component: HolidaysPage,
})

/** "Upcoming" includes today. */
const fromFor = (show: 'upcoming' | 'all') => (show === 'upcoming' ? upcomingFrom() : undefined)

function HolidaysPage() {
  const { show } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { membership } = useMembership()
  const { tenantId } = membership
  // Today's local midnight: stable all day, so it matches the loader's key.
  const { data: holidays } = useSuspenseQuery(holidaysQueryOptions(tenantId, fromFor(show)))
  const canManage = can.manageCatalog(membership.role)
  const [editing, setEditing] = useState<Holiday | 'new' | null>(null)
  const [deleting, setDeleting] = useState<Holiday | null>(null)
  const remove = useDeleteHoliday(tenantId)

  return (
    <>
      <PageHeader
        title="Holidays"
        description="Days the whole business is closed. No one can be booked on them."
        actions={
          canManage ? (
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              Add holiday
            </Button>
          ) : null
        }
      />

      <Tabs
        value={show}
        onValueChange={(value) => void navigate({ search: { show: value as 'upcoming' | 'all' }, replace: true })}
        className="mb-4"
      >
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="py-0">
        {holidays.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarOffIcon />
              </EmptyMedia>
              <EmptyTitle>No {show === 'upcoming' ? 'upcoming ' : ''}holidays</EmptyTitle>
              <EmptyDescription>
                {canManage ? 'Add festivals and closures so customers can’t book them.' : 'Nothing planned.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Holiday</TableHead>
                <TableHead>When</TableHead>
                <TableHead className="w-14 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holidays.map((holiday) => (
                <TableRow key={holiday.id}>
                  <TableCell className="pl-4 font-medium">{holiday.name}</TableCell>
                  <TableCell>{formatRange(holiday.startsAt, holiday.endsAt)}</TableCell>
                  <TableCell className="pr-4 text-right">
                    {canManage ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${holiday.name}`}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(holiday)}>Edit</DropdownMenuItem>
                          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(holiday)}>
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
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">Dates are in your time zone ({localTimeZone()}).</p>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'Add a holiday' : 'Edit holiday'}</DialogTitle>
            <DialogDescription>Closed from the start of the first day to the end of the last.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <HolidayForm
              tenantId={tenantId}
              holiday={editing === 'new' ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? 'this holiday'}?`}
        description="Those days become bookable again for anyone working them."
        confirmLabel="Delete"
        destructive
        pending={remove.isPending}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast.success(`${deleting.name} deleted.`)
              setDeleting(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </>
  )
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const holidaySchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name').max(100, 'Use at most 100 characters'),
    firstDay: z.string().regex(DAY, 'Pick a day'),
    lastDay: z.string().regex(DAY, 'Pick a day'),
  })
  .refine((v) => v.lastDay >= v.firstDay, { message: 'Can’t end before it starts', path: ['lastDay'] })
type HolidayValues = z.input<typeof holidaySchema>

function HolidayForm({ tenantId, holiday, onDone }: { tenantId: string; holiday: Holiday | null; onDone: () => void }) {
  const create = useCreateHoliday(tenantId)
  const update = useUpdateHoliday(tenantId)
  const mutation = holiday ? update : create

  const form = useAppForm({
    defaultValues: {
      name: holiday?.name ?? '',
      firstDay: holiday ? toLocalDay(holiday.startsAt) : '',
      lastDay: holiday ? toLastLocalDay(holiday.endsAt) : '',
    } as HolidayValues,
    validationLogic: validateOnBlurThenChange(),
    validators: { onDynamic: holidaySchema },
    onSubmit: async ({ value }) => {
      const body = {
        name: value.name.trim(),
        startsAt: localDayStart(value.firstDay),
        endsAt: localDayEnd(value.lastDay),
      }
      try {
        if (holiday) await update.mutateAsync({ id: holiday.id, ...body })
        else await create.mutateAsync(body)
        toast.success(holiday ? 'Holiday saved.' : `${body.name} added.`)
        onDone()
      } catch {
        // Shown by <FormError>.
      }
    },
  })

  return (
    <form onSubmit={submitHandler(form)} noValidate>
      <FieldGroup>
        <form.AppField name="name">
          {(field) => <field.TextField label="Name" placeholder="Diwali" autoFocus />}
        </form.AppField>
        <div className="grid grid-cols-2 gap-4">
          <form.AppField
            name="firstDay"
            listeners={{
              // A one-day holiday is the common case: follow the first day.
              onChange: ({ value }) => {
                const last = form.getFieldValue('lastDay')
                if (!last || last < value) form.setFieldValue('lastDay', value)
              },
            }}
          >
            {(field) => <field.TextField label="First day" type="date" />}
          </form.AppField>
          <form.AppField name="lastDay">{(field) => <field.TextField label="Last day" type="date" />}</form.AppField>
        </div>
        <FormError error={mutation.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <form.AppForm>
            <form.SubmitButton>{holiday ? 'Save' : 'Add holiday'}</form.SubmitButton>
          </form.AppForm>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
