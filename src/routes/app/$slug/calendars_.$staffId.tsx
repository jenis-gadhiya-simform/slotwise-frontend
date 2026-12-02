import { useSuspenseQuery } from '@tanstack/react-query'
import { createFileRoute, Link, notFound, redirect, useNavigate } from '@tanstack/react-router'
import { ArrowLeftIcon } from 'lucide-react'
import { z } from 'zod'
import { PageHeader } from '@/components/page-header'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMembership } from '@/features/business/use-membership'
import {
  servicesQueryOptions,
  staffServicesQueryOptions,
  timeOffQueryOptions,
  upcomingFrom,
  workingHoursQueryOptions,
} from '@/features/catalog/api'
import { StaffServicesPanel } from '@/features/catalog/components/staff-services-panel'
import { TimeOffPanel } from '@/features/catalog/components/time-off-panel'
import { WorkingHoursEditor } from '@/features/catalog/components/working-hours-editor'
import { calendarsQueryOptions } from '@/features/team/api'
import { can, canChangeSchedule, canReadSchedule } from '@/lib/permissions'

const TABS = ['hours', 'time-off', 'services'] as const
type Tab = (typeof TABS)[number]

/**
 * One calendar's schedule (F05): weekly hours, time off and services. Who
 * sees what mirrors `SchedulePolicy`: everyone their own; Owner, Manager and
 * Receptionist any calendar (only Owner and Manager change others').
 */
export const Route = createFileRoute('/app/$slug/calendars_/$staffId')({
  validateSearch: z.object({ tab: z.enum(TABS).default('hours').catch('hours') }),
  beforeLoad: ({ context, params }) => {
    if (!canReadSchedule(context.membership, params.staffId)) {
      throw redirect({ to: '/app/$slug/calendars', params: { slug: params.slug } })
    }
  },
  loader: async ({ context: { queryClient, membership }, params: { staffId } }) => {
    const { tenantId } = membership
    const [active, inactive] = await Promise.all([
      queryClient.ensureQueryData(calendarsQueryOptions(tenantId, true)),
      queryClient.ensureQueryData(calendarsQueryOptions(tenantId, false)),
      queryClient.ensureQueryData(workingHoursQueryOptions(tenantId, staffId)),
      queryClient.ensureQueryData(timeOffQueryOptions(tenantId, staffId, upcomingFrom())),
      queryClient.ensureQueryData(servicesQueryOptions(tenantId, true)),
      queryClient.ensureQueryData(staffServicesQueryOptions(tenantId, staffId)),
    ])
    const calendar = [...active.items, ...inactive.items].find((c) => c.id === staffId)
    if (!calendar) throw notFound()
    return { calendar }
  },
  head: ({ loaderData }) => ({
    meta: [{ title: `${loaderData?.calendar.displayName ?? 'Schedule'} · SlotWise` }],
  }),
  component: SchedulePage,
})

function SchedulePage() {
  const { tab } = Route.useSearch()
  const { staffId } = Route.useParams()
  const { calendar } = Route.useLoaderData()
  const navigate = useNavigate({ from: Route.fullPath })
  const { membership } = useMembership()
  const { tenantId, tenantSlug } = membership
  const { data: rows } = useSuspenseQuery(workingHoursQueryOptions(tenantId, staffId))
  const canEdit = canChangeSchedule(membership, staffId)
  const isYours = membership.staffId === staffId

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-2 -ml-2">
        <Link to="/app/$slug/calendars" params={{ slug: tenantSlug }}>
          <ArrowLeftIcon />
          Calendars
        </Link>
      </Button>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-2">
            {isYours ? 'Your schedule' : calendar.displayName}
            {!calendar.active ? <Badge variant="outline">Not taking bookings</Badge> : null}
          </span>
        }
        description={
          canEdit
            ? 'When this calendar can be booked. Changes apply to new bookings straight away.'
            : 'When this calendar can be booked.'
        }
      />

      <Tabs value={tab} onValueChange={(value) => void navigate({ search: { tab: value as Tab }, replace: true })}>
        <TabsList className="mb-4">
          <TabsTrigger value="hours">Working hours</TabsTrigger>
          <TabsTrigger value="time-off">Time off</TabsTrigger>
          <TabsTrigger value="services">Services</TabsTrigger>
        </TabsList>
        <TabsContent value="hours">
          {/* Keyed so a refetch after someone else's save resets the draft. */}
          <WorkingHoursEditor
            key={rows.map((r) => r.id).join()}
            tenantId={tenantId}
            staffId={staffId}
            rows={rows}
            canEdit={canEdit}
          />
        </TabsContent>
        <TabsContent value="time-off">
          <TimeOffPanel tenantId={tenantId} staffId={staffId} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="services">
          <StaffServicesPanel
            tenantId={tenantId}
            slug={tenantSlug}
            staffId={staffId}
            displayName={calendar.displayName}
            canEdit={can.manageCatalog(membership.role)}
          />
        </TabsContent>
      </Tabs>
    </>
  )
}
