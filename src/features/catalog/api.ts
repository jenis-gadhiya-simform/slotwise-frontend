import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api/client'
import { localDayStart, todayLocalDay } from '@/lib/local-time'
import type { Holiday, Service, TimeOff, WorkingHoursRow } from '@/lib/types'

/**
 * Catalog & schedules of the current business (F05): services, which
 * calendars offer them, working hours, time off and holidays. Everything
 * time-related is UTC on the wire; money is integer paise.
 */

export const catalogKeys = {
  all: (tenantId: string) => ['tenant', tenantId, 'catalog'] as const,
  services: (tenantId: string, active: boolean) =>
    [...catalogKeys.all(tenantId), 'services', { active }] as const,
  staff: (tenantId: string, staffId: string) => [...catalogKeys.all(tenantId), 'staff', staffId] as const,
  staffServices: (tenantId: string, staffId: string) =>
    [...catalogKeys.staff(tenantId, staffId), 'services'] as const,
  workingHours: (tenantId: string, staffId: string) =>
    [...catalogKeys.staff(tenantId, staffId), 'working-hours'] as const,
  timeOff: (tenantId: string, staffId: string, from?: string) =>
    [...catalogKeys.staff(tenantId, staffId), 'time-off', { from }] as const,
  holidays: (tenantId: string, from?: string) => [...catalogKeys.all(tenantId), 'holidays', { from }] as const,
}

const items = <T,>(data: { items: T[] }) => data.items

// ---------------------------------------------------------------------------
// Services
// ---------------------------------------------------------------------------

export const servicesQueryOptions = (tenantId: string, active: boolean) =>
  queryOptions({
    queryKey: catalogKeys.services(tenantId, active),
    queryFn: ({ signal }) => api<{ items: Service[] }>('/services', { tenantId, query: { active }, signal }),
    select: items,
  })

export interface ServiceInput {
  name: string
  durationMin: number
  bufferAfterMin: number
  priceMinor: number
  depositMinor: number
}

/** A service change can show up in any calendar's list, so refresh the whole catalog. */
function useInvalidateCatalog(tenantId: string) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: catalogKeys.all(tenantId) })
}

export function useCreateService(tenantId: string) {
  const invalidate = useInvalidateCatalog(tenantId)
  return useMutation({
    mutationFn: (body: ServiceInput) => api<Service>('/services', { method: 'POST', body, tenantId }),
    onSuccess: invalidate,
  })
}

export function useUpdateService(tenantId: string) {
  const invalidate = useInvalidateCatalog(tenantId)
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<ServiceInput> & { id: string; active?: boolean }) =>
      api<Service>(`/services/${id}`, { method: 'PATCH', body, tenantId }),
    onSuccess: invalidate,
  })
}

/** Services are never deleted: `DELETE` turns it off; `PATCH { active: true }` brings it back. */
export function useDeactivateService(tenantId: string) {
  const invalidate = useInvalidateCatalog(tenantId)
  return useMutation({
    mutationFn: (id: string) => api(`/services/${id}`, { method: 'DELETE', tenantId }),
    onSuccess: invalidate,
  })
}

export const staffServicesQueryOptions = (tenantId: string, staffId: string) =>
  queryOptions({
    queryKey: catalogKeys.staffServices(tenantId, staffId),
    queryFn: ({ signal }) => api<{ items: Service[] }>(`/staff/${staffId}/services`, { tenantId, signal }),
    select: items,
  })

export function useReplaceStaffServices(tenantId: string, staffId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (serviceIds: string[]) =>
      api<{ items: Service[] }>(`/staff/${staffId}/services`, {
        method: 'PUT',
        body: { serviceIds },
        tenantId,
      }),
    onSuccess: (data) => queryClient.setQueryData(catalogKeys.staffServices(tenantId, staffId), data),
  })
}

// ---------------------------------------------------------------------------
// Working hours
// ---------------------------------------------------------------------------

export const workingHoursQueryOptions = (tenantId: string, staffId: string) =>
  queryOptions({
    queryKey: catalogKeys.workingHours(tenantId, staffId),
    queryFn: ({ signal }) =>
      api<{ items: WorkingHoursRow[] }>(`/staff/${staffId}/working-hours`, { tenantId, signal }),
    select: items,
  })

export type WorkingHoursInput = Omit<WorkingHoursRow, 'id'>

/** Replaces the whole week atomically. */
export function useReplaceWorkingHours(tenantId: string, staffId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (rows: WorkingHoursInput[]) =>
      api<{ items: WorkingHoursRow[] }>(`/staff/${staffId}/working-hours`, {
        method: 'PUT',
        body: { items: rows },
        tenantId,
      }),
    onSuccess: (data) => queryClient.setQueryData(catalogKeys.workingHours(tenantId, staffId), data),
  })
}

// ---------------------------------------------------------------------------
// Time off
// ---------------------------------------------------------------------------

/** "Upcoming" lists: overlapping today or later (today's local midnight, stable all day). */
export const upcomingFrom = () => localDayStart(todayLocalDay())

/** Time off overlapping `[from, …)`; without `from`, all of it. */
export const timeOffQueryOptions = (tenantId: string, staffId: string, from?: string) =>
  queryOptions({
    queryKey: catalogKeys.timeOff(tenantId, staffId, from),
    queryFn: ({ signal }) =>
      api<{ items: TimeOff[] }>(`/staff/${staffId}/time-off`, { tenantId, query: { from }, signal }),
    select: items,
  })

export interface TimeOffInput {
  startsAt: string
  endsAt: string
  reason: string | null
}

function useInvalidateTimeOff(tenantId: string, staffId: string) {
  const queryClient = useQueryClient()
  return () =>
    queryClient.invalidateQueries({ queryKey: [...catalogKeys.staff(tenantId, staffId), 'time-off'] })
}

export function useCreateTimeOff(tenantId: string, staffId: string) {
  const invalidate = useInvalidateTimeOff(tenantId, staffId)
  return useMutation({
    mutationFn: (body: TimeOffInput) =>
      api<TimeOff>(`/staff/${staffId}/time-off`, { method: 'POST', body, tenantId }),
    onSuccess: invalidate,
  })
}

export function useUpdateTimeOff(tenantId: string, staffId: string) {
  const invalidate = useInvalidateTimeOff(tenantId, staffId)
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<TimeOffInput> & { id: string }) =>
      api<TimeOff>(`/staff/${staffId}/time-off/${id}`, { method: 'PATCH', body, tenantId }),
    onSuccess: invalidate,
  })
}

export function useDeleteTimeOff(tenantId: string, staffId: string) {
  const invalidate = useInvalidateTimeOff(tenantId, staffId)
  return useMutation({
    mutationFn: (id: string) => api(`/staff/${staffId}/time-off/${id}`, { method: 'DELETE', tenantId }),
    onSuccess: invalidate,
  })
}

// ---------------------------------------------------------------------------
// Holidays
// ---------------------------------------------------------------------------

/** Holidays overlapping `[from, …)`; without `from`, all of them. */
export const holidaysQueryOptions = (tenantId: string, from?: string) =>
  queryOptions({
    queryKey: catalogKeys.holidays(tenantId, from),
    queryFn: ({ signal }) => api<{ items: Holiday[] }>('/holidays', { tenantId, query: { from }, signal }),
    select: items,
  })

export interface HolidayInput {
  name: string
  startsAt: string
  endsAt: string
}

function useInvalidateHolidays(tenantId: string) {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: [...catalogKeys.all(tenantId), 'holidays'] })
}

export function useCreateHoliday(tenantId: string) {
  const invalidate = useInvalidateHolidays(tenantId)
  return useMutation({
    mutationFn: (body: HolidayInput) => api<Holiday>('/holidays', { method: 'POST', body, tenantId }),
    onSuccess: invalidate,
  })
}

export function useUpdateHoliday(tenantId: string) {
  const invalidate = useInvalidateHolidays(tenantId)
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<HolidayInput> & { id: string }) =>
      api<Holiday>(`/holidays/${id}`, { method: 'PATCH', body, tenantId }),
    onSuccess: invalidate,
  })
}

export function useDeleteHoliday(tenantId: string) {
  const invalidate = useInvalidateHolidays(tenantId)
  return useMutation({
    mutationFn: (id: string) => api(`/holidays/${id}`, { method: 'DELETE', tenantId }),
    onSuccess: invalidate,
  })
}
