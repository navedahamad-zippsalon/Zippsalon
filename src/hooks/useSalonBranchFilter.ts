import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adminService } from '@/services/admin.service'
import { userService } from '@/services/user.service'
import { useAuthStore } from '@/store/useAuthStore'
import type { Option } from '@/components/admin/AdminFilterPanel'
import { useBranchAccess } from '@/components/PermissionGuard'

export function useSalonBranchFilter(selectedSalonId?: string, selectedVendorId?: string) {
  const { user } = useAuthStore()
  const { hasAccess: canUseBranches } = useBranchAccess()
  const isAdmin = user?.roles.includes('ADMIN') || user?.roles.includes('SUPER_ADMIN')
  const isVendor = user?.roles.includes('VENDOR')

  // 1. Fetch Vendors (for Admin)
  const { data: vendorsRaw, isLoading: isVendorsLoading } = useQuery({
    queryKey: ['admin-filter-vendors', isAdmin],
    queryFn: async () => {
      if (!isAdmin) return []
      const users = await adminService.getAllUsers()
      if (!Array.isArray(users)) return []
      return users.filter((u: any) => {
        if (!u.roles) return false
        return u.roles.some((r: any) =>
          (typeof r === 'string' && (r === 'VENDOR' || r === 'SALON_OWNER')) ||
          (r?.role?.name === 'VENDOR' || r?.name === 'VENDOR' || r?.role?.name === 'SALON_OWNER' || r?.name === 'SALON_OWNER')
        )
      })
    },
    enabled: isAdmin,
    staleTime: 5 * 60 * 1000,
  })

  // Format vendor options
  const vendorOptions: Option[] = useMemo(() => {
    if (!vendorsRaw) return []
    return vendorsRaw.map((v: any) => {
      const name = `${v.firstName || ''} ${v.lastName || ''}`.trim()
      return {
        value: v.id,
        label: name || v.email || 'Vendor',
      }
    })
  }, [vendorsRaw])

  // 2. Fetch Head Offices (Salons)
  const { data: salonsRaw, isLoading: isSalonsLoading } = useQuery({
    queryKey: ['admin-filter-head-offices', isAdmin, isVendor, selectedVendorId],
    queryFn: async () => {
      if (isAdmin) {
        const res = await adminService.getAllSalons({
          limit: 100,
          filter: 'only_head_offices',
          vendorId: selectedVendorId && selectedVendorId !== 'all' && selectedVendorId !== '__all__' ? selectedVendorId : undefined,
        })
        return res?.salons || []
      }
      if (isVendor) {
        const mySalons = await userService.getAllMySalons()
        return mySalons.filter((s: any) => !s.parentId)
      }
      return []
    },
    enabled: isAdmin || isVendor,
    staleTime: 5 * 60 * 1000,
  })

  // Format salon options
  const salonOptions: Option[] = useMemo(() => {
    if (!salonsRaw) return []
    return salonsRaw.map((s: any) => ({
      value: s.id,
      label: s.name,
    }))
  }, [salonsRaw])

  // 3. Fetch Branches (dependent on selectedSalonId and selectedVendorId)
  const { data: branchesRaw, isLoading: isBranchesLoading } = useQuery({
    queryKey: ['admin-filter-branches', selectedSalonId, selectedVendorId, isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) {
        if (selectedSalonId && selectedSalonId !== 'all' && selectedSalonId !== '__all__') {
          const res = await adminService.getAllSalons({
            limit: 100,
            filter: 'only_branches',
            parentId: selectedSalonId,
          })
          return res?.salons || []
        }
        if (selectedVendorId && selectedVendorId !== 'all' && selectedVendorId !== '__all__') {
          const res = await adminService.getAllSalons({
            limit: 100,
            filter: 'only_branches',
            vendorId: selectedVendorId,
          })
          return res?.salons || []
        }
        // If no specific salon/vendor is selected, load all branches
        const res = await adminService.getAllSalons({
          limit: 100,
          filter: 'only_branches',
        })
        return res?.salons || []
      }
      if (isVendor) {
        const mySalons = await userService.getAllMySalons()
        if (selectedSalonId && selectedSalonId !== 'all' && selectedSalonId !== '__all__') {
          return mySalons.filter((s: any) => s.parentId === selectedSalonId)
        }
        return mySalons.filter((s: any) => !!s.parentId)
      }
      return []
    },
    enabled: (isAdmin || isVendor) && canUseBranches,
    staleTime: 5 * 60 * 1000,
  })

  // Format branch options
  const branchOptions: Option[] = useMemo(() => {
    if (!canUseBranches || !branchesRaw) return []
    return branchesRaw.map((b: any) => ({
      value: b.id,
      label: b.name,
    }))
  }, [branchesRaw, canUseBranches])

  return {
    vendorOptions,
    isVendorsLoading,
    salonOptions,
    isSalonsLoading,
    branchOptions,
    isBranchesLoading: canUseBranches && isBranchesLoading,
  }
}
