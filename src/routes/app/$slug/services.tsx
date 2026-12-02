import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { MoreHorizontalIcon, PlusIcon, ScissorsIcon } from 'lucide-react'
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
  servicesQueryOptions,
  useCreateService,
  useDeactivateService,
  useUpdateService,
  type ServiceInput,
} from '@/features/catalog/api'
import { errorMessage } from '@/lib/api/errors'
import { formatMinutes } from '@/lib/format'
import { formatInr, paiseToRupees, rupeesToPaise } from '@/lib/money'
import { can } from '@/lib/permissions'
import type { Service } from '@/lib/types'

/** The catalog (F05): any member reads it; Owner and Manager change it. */
export const Route = createFileRoute('/app/$slug/services')({
  validateSearch: z.object({ show: z.enum(['active', 'inactive']).default('active').catch('active') }),
  loaderDeps: ({ search }) => ({ active: search.show === 'active' }),
  loader: ({ context: { queryClient, membership }, deps }) =>
    queryClient.ensureQueryData(servicesQueryOptions(membership.tenantId, deps.active)),
  head: () => ({ meta: [{ title: 'Services · SlotWise' }] }),
  component: ServicesPage,
})

function ServicesPage() {
  const { show } = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const { membership } = useMembership()
  const { tenantId } = membership
  const { data: services } = useSuspenseQuery(servicesQueryOptions(tenantId, show === 'active'))
  const canManage = can.manageCatalog(membership.role)
  const [editing, setEditing] = useState<Service | 'new' | null>(null)
  const [deactivating, setDeactivating] = useState<Service | null>(null)
  const update = useUpdateService(tenantId)
  const deactivate = useDeactivateService(tenantId)

  const reactivate = (service: Service) =>
    update.mutate(
      { id: service.id, active: true },
      {
        onSuccess: () => toast.success(`${service.name} is back in the catalog.`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    )

  return (
    <>
      <PageHeader
        title="Services"
        description="What customers can book: how long it takes, what it costs and the deposit to confirm."
        actions={
          canManage ? (
            <Button onClick={() => setEditing('new')}>
              <PlusIcon />
              Add service
            </Button>
          ) : null
        }
      />

      <Tabs
        value={show}
        onValueChange={(value) => void navigate({ search: { show: value as 'active' | 'inactive' }, replace: true })}
        className="mb-4"
      >
        <TabsList>
          <TabsTrigger value="active">Offered</TabsTrigger>
          <TabsTrigger value="inactive">Turned off</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card className="py-0">
        {services.length === 0 ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <ScissorsIcon />
              </EmptyMedia>
              <EmptyTitle>{show === 'active' ? 'No services yet' : 'No services are turned off'}</EmptyTitle>
              <EmptyDescription>
                {show === 'active'
                  ? canManage
                    ? 'Add what you offer, then choose who offers it on each calendar.'
                    : 'An Owner or Manager adds services.'
                  : 'Services you turn off are kept here, so past bookings keep theirs.'}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Service</TableHead>
                <TableHead>Duration</TableHead>
                <TableHead>Break after</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Deposit</TableHead>
                <TableHead className="w-14 pr-4">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {services.map((service) => (
                <TableRow key={service.id}>
                  <TableCell className="pl-4 font-medium">{service.name}</TableCell>
                  <TableCell>{formatMinutes(service.durationMin)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {service.bufferAfterMin ? formatMinutes(service.bufferAfterMin) : '—'}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatInr(service.priceMinor)}</TableCell>
                  <TableCell className="text-right text-muted-foreground tabular-nums">
                    {service.depositMinor ? formatInr(service.depositMinor) : 'None'}
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    {canManage ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${service.name}`}>
                            <MoreHorizontalIcon />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(service)}>Edit</DropdownMenuItem>
                          {service.active ? (
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeactivating(service)}>
                              Turn off
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => reactivate(service)}>Offer again</DropdownMenuItem>
                          )}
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

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing === 'new' ? 'Add a service' : 'Edit service'}</DialogTitle>
            <DialogDescription>Prices are in rupees. The deposit is what customers pay to confirm.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <ServiceForm
              tenantId={tenantId}
              service={editing === 'new' ? null : editing}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deactivating !== null}
        onOpenChange={(open) => !open && setDeactivating(null)}
        title={`Turn off ${deactivating?.name ?? 'this service'}?`}
        description="Customers can no longer book it. Existing bookings keep it, and you can offer it again later."
        confirmLabel="Turn off"
        destructive
        pending={deactivate.isPending}
        onConfirm={() =>
          deactivating &&
          deactivate.mutate(deactivating.id, {
            onSuccess: () => {
              toast.success(`${deactivating.name} is turned off.`)
              setDeactivating(null)
            },
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      />
    </>
  )
}

const minutesSchema = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .regex(/^\d+$/, 'Whole minutes only')
    .refine((v) => Number(v) >= min && Number(v) <= max, `${label}: ${min}–${max} minutes`)

const rupeesSchema = z
  .string()
  .trim()
  .refine((v) => rupeesToPaise(v) !== null, 'Enter an amount like 499 or 499.50')
  .refine((v) => (rupeesToPaise(v) ?? 0) <= 1_000_000_000, 'At most ₹1,00,00,000')

const serviceSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name').max(100, 'Use at most 100 characters'),
    durationMin: minutesSchema(15, 480, 'Duration'),
    bufferAfterMin: minutesSchema(0, 240, 'Break'),
    price: rupeesSchema,
    deposit: rupeesSchema,
  })
  .refine((v) => (rupeesToPaise(v.deposit) ?? 0) <= (rupeesToPaise(v.price) ?? 0), {
    message: 'The deposit can’t be more than the price',
    path: ['deposit'],
  })
type ServiceValues = z.input<typeof serviceSchema>

function ServiceForm({
  tenantId,
  service,
  onDone,
}: {
  tenantId: string
  service: Service | null
  onDone: () => void
}) {
  const create = useCreateService(tenantId)
  const update = useUpdateService(tenantId)
  const mutation = service ? update : create

  const form = useAppForm({
    defaultValues: {
      name: service?.name ?? '',
      durationMin: String(service?.durationMin ?? 30),
      bufferAfterMin: String(service?.bufferAfterMin ?? 0),
      price: service ? paiseToRupees(service.priceMinor) : '',
      deposit: service ? paiseToRupees(service.depositMinor) : '0',
    } as ServiceValues,
    validationLogic: validateOnBlurThenChange(),
    validators: { onDynamic: serviceSchema },
    onSubmit: async ({ value }) => {
      const body: ServiceInput = {
        name: value.name.trim(),
        durationMin: Number(value.durationMin),
        bufferAfterMin: Number(value.bufferAfterMin),
        priceMinor: rupeesToPaise(value.price) ?? 0,
        depositMinor: rupeesToPaise(value.deposit) ?? 0,
      }
      try {
        if (service) {
          await update.mutateAsync({ id: service.id, ...body })
          toast.success('Service saved.')
        } else {
          await create.mutateAsync(body)
          toast.success(`${body.name} added.`)
        }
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
          {(field) => <field.TextField label="Name" placeholder="Haircut" autoFocus />}
        </form.AppField>
        <div className="grid grid-cols-2 gap-4">
          <form.AppField name="durationMin">
            {(field) => <field.TextField label="Duration (min)" inputMode="numeric" />}
          </form.AppField>
          <form.AppField name="bufferAfterMin">
            {(field) => (
              <field.TextField label="Break after (min)" inputMode="numeric" description="Cleanup before the next one." />
            )}
          </form.AppField>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <form.AppField name="price">
            {(field) => <field.TextField label="Price (₹)" inputMode="decimal" placeholder="500" />}
          </form.AppField>
          <form.AppField name="deposit">
            {(field) => <field.TextField label="Deposit (₹)" inputMode="decimal" description="0 for no deposit." />}
          </form.AppField>
        </div>
        <FormError error={mutation.error} />
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <form.AppForm>
            <form.SubmitButton>{service ? 'Save' : 'Add service'}</form.SubmitButton>
          </form.AppForm>
        </DialogFooter>
      </FieldGroup>
    </form>
  )
}
