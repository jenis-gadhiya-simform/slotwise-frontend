import { useSuspenseQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { FormError } from '@/components/form-error'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { Switch } from '@/components/ui/switch'
import { formatMinutes } from '@/lib/format'
import { formatInr } from '@/lib/money'
import { servicesQueryOptions, staffServicesQueryOptions, useReplaceStaffServices } from '../api'

interface StaffServicesPanelProps {
  tenantId: string
  slug: string
  staffId: string
  displayName: string
  canEdit: boolean
}

/** Which services this calendar offers (`PUT /staff/:id/services`, Owner/Manager). */
export function StaffServicesPanel({ tenantId, slug, staffId, displayName, canEdit }: StaffServicesPanelProps) {
  const { data: catalog } = useSuspenseQuery(servicesQueryOptions(tenantId, true))
  const { data: offered } = useSuspenseQuery(staffServicesQueryOptions(tenantId, staffId))
  const activeIds = useMemo(() => new Set(catalog.map((s) => s.id)), [catalog])
  // Only active services can be offered; a turned-off one drops out on save.
  const initial = useMemo(() => offered.filter((s) => activeIds.has(s.id)).map((s) => s.id), [offered, activeIds])
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial))
  const replace = useReplaceStaffServices(tenantId, staffId)
  const dirty = selected.size !== initial.length || initial.some((id) => !selected.has(id))
  const turnedOff = offered.filter((s) => !activeIds.has(s.id))

  if (!canEdit) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Services</CardTitle>
          <CardDescription>What customers can book with {displayName}.</CardDescription>
        </CardHeader>
        <CardContent>
          {offered.length === 0 ? (
            <p className="text-sm text-muted-foreground">No services yet. An Owner or Manager chooses them.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {offered.map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-2">
                  <span>
                    {s.name} {!s.active ? <Badge variant="outline">Turned off</Badge> : null}
                  </span>
                  <span className="text-muted-foreground">
                    {formatMinutes(s.durationMin)} · {formatInr(s.priceMinor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    )
  }

  const toggle = (id: string, on: boolean) =>
    setSelected((current) => {
      const next = new Set(current)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })

  const save = () =>
    replace.mutate([...selected], {
      onSuccess: () => toast.success(`Services for ${displayName} saved.`),
    })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Services</CardTitle>
        <CardDescription>Choose what customers can book with {displayName}.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-1">
        {catalog.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No services yet.{' '}
            <Link to="/app/$slug/services" params={{ slug }} className="text-primary underline-offset-4 hover:underline">
              Add your first service
            </Link>
            .
          </p>
        ) : (
          catalog.map((service) => (
            <label
              key={service.id}
              className="flex cursor-pointer items-center justify-between gap-4 rounded-md px-2 py-2 hover:bg-muted/50"
            >
              <span className="grid text-sm">
                <span className="font-medium">{service.name}</span>
                <span className="text-muted-foreground">
                  {formatMinutes(service.durationMin)} · {formatInr(service.priceMinor)}
                </span>
              </span>
              <Switch checked={selected.has(service.id)} onCheckedChange={(on) => toggle(service.id, on)} />
            </label>
          ))
        )}
        {turnedOff.length > 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Also linked but turned off: {turnedOff.map((s) => s.name).join(', ')}. Saving removes them.
          </p>
        ) : null}
        <div className="mt-2">
          <FormError error={replace.error} />
        </div>
      </CardContent>
      <CardFooter className="justify-end gap-2">
        <Button variant="ghost" onClick={() => setSelected(new Set(initial))} disabled={!dirty || replace.isPending}>
          Reset
        </Button>
        <Button onClick={save} disabled={(!dirty && turnedOff.length === 0) || replace.isPending}>
          {replace.isPending ? <Spinner /> : null}
          Save services
        </Button>
      </CardFooter>
    </Card>
  )
}
