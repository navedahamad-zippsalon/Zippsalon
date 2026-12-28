import apiClient from '@/lib/api-client'
import { exportAdminData } from '@/services/export.service'
import { compactFilters, type StaffAdminFilters, type AdminListFilters } from '@/types/admin-filters'

export interface Staff {
  id: string
  userId: string
  salonId: string
  employeeId?: string | null
  employmentStatus?: StaffEmploymentStatus | null
  role?: string
  designation?: string
  avatar?: string | null
  profileImage?: string | null
  commission?: number | string | { percentage?: number | string | null } | null
  monthlyRevenue?: number | string | null
  rating?: number | string | null
  attendance?: number | string | null
  status?: string
  performance?: StaffPerformance | null
  isActive: boolean
  user: {
    id: string
    firstName: string
    lastName?: string
    email: string
    phone: string
    countryCode: string
    avatar?: string | null
    profileImage?: string | null
  }
  salon: {
    id: string
    name: string
    parentId?: string | null
    parent?: {
      id: string
      name: string
    } | null
    address?: any
  }
  mainSalonId?: string
  branchId?: string | null
  branch?: { id: string; name: string } | null
  staffRole?: StaffRoleSummary | null
  staffProfile?: StaffProfile | null
  createdBy?: { firstName: string, lastName?: string }
  updatedBy?: { firstName: string, lastName?: string }
  createdAt: string
  updatedAt: string
}

export type StaffEmploymentStatus = 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED'

export interface StaffLiveAvailability {
  staffId: string
  branchId: string
  status: 'ACTIVE' | 'INACTIVE' | 'BUSY' | 'OFFLINE' | string
  updatedAt?: string
  attendanceStatus?: string | null
  attendance?: {
    checkInTime?: string | null
    checkOutTime?: string | null
    totalWorkingMinutes?: number | null
  } | null
  shift?: {
    startTime?: string | null
    endTime?: string | null
    weeklyOff?: boolean
    working?: boolean
    breakStartTime?: string | null
    breakEndTime?: string | null
  }
  currentService?: {
    serviceName?: string | null
    startTime?: string | null
    endTime?: string | null
  } | null
  availableSlots: Array<{
    slotId?: string
    startTime: string
    endTime: string
    status?: string
  }>
}

export interface StaffRoleSummary {
  id: string
  name: string
  permissions?: Array<{ permission: { id: string; action: string } }>
}

export interface StaffProfile {
  id: string
  employeeId: string
  profilePhotoUrl?: string | null
  whatsappNumber?: string | null
  alternateMobileNumber?: string | null
  address?: string | null
  country?: string | null
  state?: string | null
  city?: string | null
  pincode?: string | null
  emergencyContactName?: string | null
  emergencyContactNumber?: string | null
  emergencyRelationship?: string | null
  designation?: string | null
  jobRole?: string | null
  department?: string | null
  employmentType?: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'FREELANCER' | null
  joiningDate?: string | null
  reportingManagerId?: string | null
  employmentStatus?: StaffEmploymentStatus | null
  experienceYears?: number | string | null
  previousCompany?: string | null
  previousDesignation?: string | null
  description?: string | null
  specialization?: string | null
  skills?: string[]
  serviceCategoryIds?: string[]
  certifications?: string[]
  professionalQualification?: string | null
  languagesKnown?: string[]
  bio?: string | null
  portfolioImages?: string[] | null
  serviceAssignments?: Array<{ serviceId: string; service: { id: string; name: string; categoryId?: string | null } }>
  workingSchedule?: StaffSchedule | null
}

export interface StaffProfileInput {
  personal?: {
    profilePhotoUrl?: string
    whatsappNumber?: string
    alternateMobileNumber?: string
    address?: string
    country?: string
    state?: string
    city?: string
    pincode?: string
    emergencyContactName?: string
    emergencyContactNumber?: string
    emergencyRelationship?: string
  }
  employment?: {
    designation?: string
    jobRole?: string
    department?: string
    employmentType?: 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'FREELANCER'
    joiningDate?: string
    reportingManagerId?: string
    employmentStatus?: StaffEmploymentStatus
    experienceYears?: number
    previousCompany?: string
    previousDesignation?: string
    description?: string
  }
  professional?: {
    specialization?: string
    skills?: string[]
    serviceCategoryIds?: string[]
    serviceIds?: string[]
    certifications?: string[]
    professionalQualification?: string
    languagesKnown?: string[]
    bio?: string
    portfolioImages?: string[]
  }
  salary?: StaffSalaryInput
  commission?: StaffCommissionInput
  schedule?: StaffScheduleInput
  bankDetails?: StaffBankDetailsInput
}

export interface StaffCreatePayload {
  salonId: string
  branchId?: string
  role?: string
  staffRoleId?: string
  isActive?: boolean
  user: {
    id?: string
    firstName: string
    lastName?: string
    email: string
    phone: string
    countryCode?: string
    password?: string
    gender?: 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY'
    dob?: string
  }
  profile?: StaffProfileInput
}

export interface StaffUpdatePayload {
  salonId?: string
  branchId?: string | null
  role?: string
  staffRoleId?: string
  isActive?: boolean
  user?: Partial<StaffCreatePayload['user']>
  profile?: StaffProfileInput
}

export interface StaffBankDetailsInput {
  accountHolderName?: string
  bankName?: string
  accountNumber?: string
  ifscCode?: string
  accountType?: 'SAVINGS' | 'CURRENT' | 'SALARY' | 'OTHER'
  branchName?: string | null
  upiId?: string | null
  upiName?: string | null
}

export interface StaffBankDetails extends Omit<StaffBankDetailsInput, 'accountNumber'> {
  id: string
  accountNumber: string
  hasBankDetails: boolean
  isVerified?: boolean
  hasQrCode?: boolean
}

export interface StaffSalaryInput {
  salaryType: 'FIXED' | 'HOURLY' | 'DAILY' | 'COMMISSION_BASED'
  basicSalary?: number | null
  allowances?: number
  incentives?: number
  paymentFrequency?: 'MONTHLY' | 'WEEKLY' | 'DAILY' | null
  paymentMethod?: 'BANK_TRANSFER' | 'CASH' | 'UPI' | 'CHEQUE' | 'OTHER' | null
  effectiveDate: string
  status?: 'ACTIVE' | 'ON_HOLD' | 'ENDED'
  notes?: string | null
}

export interface StaffCommissionRuleInput {
  serviceId?: string
  categoryId?: string
  rateType: 'PERCENTAGE' | 'FIXED'
  rate: number
}

export interface StaffCommissionInput {
  enabled: boolean
  commissionType: 'PERCENTAGE' | 'FIXED_PER_SERVICE' | 'SERVICE_WISE' | 'CATEGORY_WISE'
  defaultCommissionPercent?: number
  defaultFixedCommission?: number
  effectiveDate: string
  isActive?: boolean
  rules?: StaffCommissionRuleInput[]
}

export interface StaffScheduleInput {
  workingDays?: string[]
  weeklyOffDays?: string[]
  shiftStartTime?: string
  shiftEndTime?: string
  breakStartTime?: string
  breakEndTime?: string
  leaveEligibility?: boolean
  appointmentAvailability?: boolean
  maximumDailyBookings?: number | null
  isActive?: boolean
}

export interface StaffSchedule extends StaffScheduleInput {
  id?: string
  staffProfileId?: string
}

export type StaffDocumentType =
  | 'AADHAAR'
  | 'PAN'
  | 'ADDRESS_PROOF'
  | 'PROFESSIONAL_CERTIFICATE'
  | 'EXPERIENCE_LETTER'
  | 'BANK_PROOF'
  | 'EMPLOYMENT_AGREEMENT'
  | 'OTHER'

export interface StaffDocument {
  id: string
  documentType: StaffDocumentType
  documentNumber?: string
  originalFileName: string
  mimeType: string
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED'
  expiryDate?: string | null
  uploadedAt: string
  downloadUrl: string
}

export interface StaffProfileCompletion {
  completionPercentage: number
  completedSections: string[]
  pendingSections: string[]
  missingRequiredFields: string[]
}

export interface StaffPagedResource<T> {
  items: T[]
  pagination?: StaffPagination
}

export interface StaffPerformance {
  monthlyRevenue?: number | string | null
  commissionPercentage?: number | string | null
  rating?: number | string | null
  reviewCount?: number | string | null
  attendancePercentage?: number | string | null
  totalBookings?: number | string | null
  completedBookings?: number | string | null
}

export interface Attendance {
  id: string
  staffId: string
  date: string
  status: 'PRESENT' | 'HALF_DAY' | 'ABSENT'
  markedById: string
  staff?: Staff
}

export interface AttendanceFilters extends Record<string, unknown> {
  vendorId?: string
  salonId?: string
  branchId?: string
  staffId?: string
  status?: string
  search?: string
  date?: string
  month?: string
  startDate?: string
  endDate?: string
  page?: number
  limit?: number
}

export interface StaffPagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface StaffPage {
  items: Staff[]
  pagination: StaffPagination
}

const normalizeStaffPage = (payload: unknown, fallbackPage: number, fallbackLimit: number): StaffPage => {
  const root = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>
  const nested = (root.data && typeof root.data === 'object' && !Array.isArray(root.data) ? root.data : {}) as Record<string, unknown>
  const source = Object.keys(nested).length ? nested : root
  const items = [source.data, source.items, source.staff, source.results, root.data, root.items, root.staff, root.results]
    .find(Array.isArray) as Staff[] | undefined
  const paginationSource = (source.pagination || source.meta || root.pagination || root.meta || {}) as Record<string, unknown>
  const total = Number(paginationSource.total ?? paginationSource.count ?? 0)
  const totalPages = Number(paginationSource.totalPages ?? paginationSource.total_pages ?? paginationSource.pages ?? (total ? Math.ceil(total / fallbackLimit) : 1))
  const page = Number(paginationSource.page ?? paginationSource.currentPage ?? paginationSource.current_page ?? fallbackPage)

  return {
    items: items || [],
    pagination: {
      page,
      limit: Number(paginationSource.limit ?? fallbackLimit),
      total: Number.isFinite(total) ? total : 0,
      totalPages: Math.max(Number.isFinite(totalPages) ? totalPages : 1, 1),
      hasNextPage: Boolean(paginationSource.hasNextPage ?? paginationSource.has_next_page ?? paginationSource.hasNext ?? (page < totalPages)),
      hasPreviousPage: Boolean(paginationSource.hasPreviousPage ?? paginationSource.has_previous_page ?? paginationSource.hasPrevious ?? (page > 1)),
    },
  }
}

export const staffService = {
  getAllStaff: async (salonId?: string, filters: StaffAdminFilters | AdminListFilters = {}, signal?: AbortSignal): Promise<Staff[]> => {
    const res = await apiClient.get('/staff', {
      params: compactFilters({ salonId: salonId === 'all' ? undefined : salonId, ...filters }),
      signal,
    })
    return res.data.data
  },

  getStaffPage: async (
    salonId?: string,
    filters: StaffAdminFilters | AdminListFilters = {},
    signal?: AbortSignal,
  ): Promise<StaffPage> => {
    const page = Math.max(Number(filters.page) || 1, 1)
    const limit = Math.min(Math.max(Number(filters.limit) || 10, 1), 100)
    const res = await apiClient.get('/staff', {
      // Keep request parameters separate from Axios configuration so an
      // AbortSignal can never become `signal=[object AbortSignal]` in the URL.
      params: compactFilters({ salonId: salonId === 'all' ? undefined : salonId, ...filters, page, limit }),
      signal,
    })
    return normalizeStaffPage(res.data, page, limit)
  },

  getStaffById: async (id: string): Promise<Staff> => {
    const res = await apiClient.get(`/staff/${id}`)
    return res.data.data
  },

  addStaff: async (payload: StaffCreatePayload): Promise<Staff> => {
    const res = await apiClient.post('/staff', payload)
    return res.data.data
  },

  updateStaff: async (id: string, payload: StaffUpdatePayload): Promise<Staff> => {
    const res = await apiClient.put(`/staff/${id}`, payload)
    return res.data.data
  },

  deleteStaff: async (id: string): Promise<void> => {
    await apiClient.delete(`/staff/${id}`)
  },

  markAttendance: async (payload: { staffId: string, date: string, status: string }): Promise<Attendance> => {
    const res = await apiClient.post('/staff/attendance', payload)
    return res.data.data
  },

  getSalonAttendance: async (
    salonIdOrFilters?: string | AttendanceFilters,
    startDate?: string,
    endDate?: string,
    signal?: AbortSignal,
  ): Promise<Attendance[]> => {
    const params = typeof salonIdOrFilters === 'string'
      ? { salonId: salonIdOrFilters, startDate, endDate }
      : salonIdOrFilters || {}
    const res = await apiClient.get('/staff/attendance', { params: compactFilters(params), signal })
    return res.data?.data ?? res.data
  },

  getMyAttendance: async (): Promise<Attendance[]> => {
    const res = await apiClient.get('/staff/me/attendance')
    return res.data.data
  },

  getBankDetails: async (id: string): Promise<StaffBankDetails | null> => {
    const res = await apiClient.get(`/staff/${id}/bank-details`)
    return res.data.data
  },

  saveBankDetails: async (id: string, payload: StaffBankDetailsInput, exists: boolean): Promise<StaffBankDetails> => {
    const res = exists
      ? await apiClient.put(`/staff/${id}/bank-details`, payload)
      : await apiClient.post(`/staff/${id}/bank-details`, payload)
    return res.data.data
  },

  getSalary: async (id: string): Promise<StaffSalaryInput | null> => {
    const res = await apiClient.get(`/staff/${id}/salary`)
    return res.data.data
  },

  getCommission: async (id: string): Promise<(StaffCommissionInput & { rules?: Array<StaffCommissionRuleInput & { id: string }> }) | null> => {
    const res = await apiClient.get(`/staff/${id}/commission`)
    return res.data.data
  },

  getSchedule: async (id: string): Promise<StaffSchedule | null> => {
    const res = await apiClient.get(`/staff/${id}/schedule`)
    return res.data.data
  },

  getLiveAvailability: async (staffId: string, branchId?: string, signal?: AbortSignal): Promise<StaffLiveAvailability> => {
    const res = await apiClient.get('/staff/availability', {
      params: compactFilters({ staffId, branchId }),
      signal,
    })
    return res.data.data
  },

  getDocuments: async (id: string): Promise<StaffDocument[]> => {
    const res = await apiClient.get(`/staff/${id}/documents`)
    return res.data.data
  },

  uploadDocument: async (
    id: string,
    file: File,
    metadata: { documentType: StaffDocumentType; documentNumber?: string; expiryDate?: string },
  ): Promise<StaffDocument> => {
    const formData = new FormData()
    formData.append('file', file, file.name)
    formData.append('documentType', metadata.documentType)
    if (metadata.documentNumber) formData.append('documentNumber', metadata.documentNumber)
    if (metadata.expiryDate) formData.append('expiryDate', metadata.expiryDate)
    const res = await apiClient.post(`/staff/${id}/documents`, formData, {
      headers: { 'Content-Type': undefined },
      transformRequest: [(data) => data],
    })
    return res.data.data
  },

  downloadDocument: async (id: string, documentId: string): Promise<Blob> => {
    const res = await apiClient.get(`/staff/${id}/documents/${documentId}/download`, { responseType: 'blob' })
    return res.data
  },

  deleteDocument: async (id: string, documentId: string): Promise<void> => {
    await apiClient.delete(`/staff/${id}/documents/${documentId}`)
  },

  getBookings: async (id: string, page = 1, limit = 20): Promise<StaffPagedResource<Record<string, unknown>>> => {
    const res = await apiClient.get(`/staff/${id}/bookings`, { params: { page, limit } })
    return { items: res.data.items || [], pagination: res.data.pagination }
  },

  getAttendanceRecords: async (id: string, page = 1, limit = 20): Promise<StaffPagedResource<Attendance>> => {
    const res = await apiClient.get(`/staff/${id}/attendance`, { params: { page, limit } })
    return { items: res.data.items || [], pagination: res.data.pagination }
  },

  getPerformance: async (id: string): Promise<StaffPerformance> => {
    const res = await apiClient.get(`/staff/${id}/performance`)
    return res.data.data
  },

  getProfileCompletion: async (id: string): Promise<StaffProfileCompletion> => {
    const res = await apiClient.get(`/staff/${id}/profile-completion`)
    return res.data.data
  },

  uploadProfileImage: async (file: File): Promise<string> => {
    const formData = new FormData()
    formData.append('file', file, file.name || 'staff-profile')
    const res = await apiClient.post('/upload?folder=staff-images', formData, {
      headers: { 'Content-Type': undefined },
      transformRequest: [(data) => data],
    })
    return res.data.data.url
  },

  exportStaff: (filters: StaffAdminFilters | AdminListFilters) =>
    exportAdminData({ module: 'staff', filters, fallbackFilename: 'staff_filtered.csv' }),
}
