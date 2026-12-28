export interface BaseAdminFilters {
  search?: string
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

export interface ServiceAdminFilters extends BaseAdminFilters {
  vendorId?: string
  salonId?: string
  branchId?: string
  status?: string
  categoryId?: string
}

export interface CustomerAdminFilters extends BaseAdminFilters {
  vendorId?: string
  salonId?: string
  branchId?: string
  status?: string
}

export interface StaffAdminFilters extends BaseAdminFilters {
  vendorId?: string
  salonId?: string
  branchId?: string
  staffId?: string
  status?: string
  role?: string
  designation?: string
}

export interface BookingAdminFilters extends BaseAdminFilters {
  vendorId?: string
  salonId?: string
  branchId?: string
  staffId?: string
  status?: string
  source?: 'APP' | 'WEB'
  dateFrom?: string
  dateTo?: string
  startDate?: string
  endDate?: string
}

export interface BranchAdminFilters extends BaseAdminFilters {
  salonId?: string
  parentId?: string
  branchId?: string
  status?: string
}

export interface SalonAdminFilters extends BaseAdminFilters {
  vendorId?: string
  country?: string
  city?: string
  state?: string
  salonId?: string
  branchId?: string
  status?: string
  parentId?: string
  filter?: 'only_head_offices' | 'only_branches'
}

export interface AdminListFilters extends BaseAdminFilters {
  country?: string
  state?: string
  city?: string
  salonId?: string
  branchId?: string
  vendorId?: string
  parentId?: string
  filter?: string
  status?: string
  dateFrom?: string
  dateTo?: string
  startDate?: string
  endDate?: string
  role?: string
  plan?: string
  categoryId?: string
}

import { normalizeFilters } from '@/lib/filter-utils'

export const compactFilters = normalizeFilters
