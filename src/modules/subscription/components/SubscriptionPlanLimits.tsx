import { HardDrive, Users, UserRound, GitBranch, CalendarDays } from 'lucide-react'
import type { SubscriptionPlan } from '@/types/subscription'

const limitValue = (value?: number | null) => value === null || value === undefined ? 'Unlimited' : value.toLocaleString()

const storageValue = (value?: number | string | null) => {
  if (value === null || value === undefined) return 'Unlimited'
  if (typeof value === 'string' && /[a-z]/i.test(value)) return value
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return '—'
  return numeric >= 1024 ? `${(numeric / 1024).toLocaleString(undefined, { maximumFractionDigits: 1 })} GB` : `${numeric.toLocaleString()} MB`
}

export function SubscriptionPlanLimits({ plan }: { plan: SubscriptionPlan }) {
  const limits = [
    { label: 'Customers', value: limitValue(plan.maxCustomers), icon: Users },
    { label: 'Staff', value: limitValue(plan.maxStaff), icon: UserRound },
    { label: 'Branches', value: limitValue(plan.maxBranches), icon: GitBranch },
    { label: 'Storage', value: storageValue(plan.maxStorage), icon: HardDrive },
    { label: 'Bookings / month', value: limitValue(plan.maxBookingsPerMonth ?? plan.maxBookings), icon: CalendarDays },
  ]
  return <div className="grid grid-cols-2 gap-3 border-y py-4 sm:grid-cols-3">{limits.map(({ label, value, icon: Icon }) => <div key={label} className="flex items-start gap-2"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" /><div><p className="text-xs text-muted-foreground">{label}</p><p className="font-semibold">{value}</p></div></div>)}</div>
}
