import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adminService } from '@/services/admin.service'
import { userService } from '@/services/user.service'
import { useBranchAccess } from '@/components/PermissionGuard'

type Location = { id: string; name: string; parentId?: string | null; branches?: Location[] }

export default function FeedLocationFields({ salonId, branchId, onSalonChange, onBranchChange }: { salonId: string; branchId: string; onSalonChange: (id: string) => void; onBranchChange: (id: string) => void }) {
  const { hasAccess: hasBranchAccess } = useBranchAccess()
  const { data: owned } = useQuery({ queryKey: ['feed-user-salons'], queryFn: userService.getAllMySalons })
  const { data: adminData } = useQuery({ queryKey: ['feed-admin-salons'], queryFn: () => adminService.getAllSalons({ limit: 100 }), enabled: false })
  const salons = useMemo(() => {
    const source: Location[] = Array.isArray(owned) ? owned : (adminData?.salons || [])
    return source.filter((item: Location) => !item.parentId)
  }, [owned, adminData])
  const selected = salons.find((salon: Location) => salon.id === salonId)
  const branches = hasBranchAccess ? selected?.branches || [] : []
  useEffect(() => {
    if (hasBranchAccess && salonId && !branchId && branches.length) onBranchChange(branches[0].id)
  }, [hasBranchAccess, salonId, branchId, branches, onBranchChange])
  return <div className={`grid gap-3 ${hasBranchAccess ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
    <select className="h-10 rounded-md border bg-background px-3" value={salonId} onChange={(e) => { onSalonChange(e.target.value); onBranchChange('') }}>
      <option value="">Select salon</option>{salons.map((salon: Location) => <option key={salon.id} value={salon.id}>{salon.name}</option>)}
    </select>
    {hasBranchAccess && <select className="h-10 rounded-md border bg-background px-3" value={branchId} onChange={(e) => onBranchChange(e.target.value)} disabled={!salonId || !branches.length}>
      <option value="">{branches.length ? 'Select branch (optional)' : 'Main salon'}</option>{branches.map((branch: Location) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
    </select>}
  </div>
}