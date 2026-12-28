import apiClient from '@/lib/api-client'

export type StaffInvitationStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'EXPIRED' | 'REVOKED'

export interface StaffInvitation {
  id: string
  salonId: string
  branchId: string | null
  staffName: string | null
  staffEmail: string | null
  staffPhone: string | null
  designation: string | null
  status: StaffInvitationStatus
  expiresAt: string
  submittedAt: string | null
  staffId: string | null
  inviteCode?: string | null
  revokedAt: string | null
  createdAt: string
  updatedAt: string
  branch?: { id: string; name: string } | null
  salon?: { id: string; name: string } | null
  draft?: { data?: Record<string, unknown>; completed?: string[] } | null
  documents?: Array<{ id: string; documentType: string; originalFileName: string; mimeType: string; verificationStatus?: string; uploadedAt?: string }>
}

export interface StaffInvitationPage {
  items: StaffInvitation[]
  pagination: { page: number; limit: number; total: number; pages: number }
}

export type StaffApplicationStatus = 'DRAFT' | 'SUBMITTED' | 'PENDING_APPROVAL' | 'CHANGES_REQUESTED' | 'APPROVED' | 'REJECTED'

export interface StaffApplication {
  id: string
  invitationId: string
  salonId: string
  branchId: string | null
  status: StaffApplicationStatus
  data: Record<string, unknown>
  submittedAt: string | null
  reviewedAt: string | null
  approvedAt: string | null
  rejectedAt: string | null
  rejectionReason: string | null
  changesRequestedReason: string | null
  staffId: string | null
  createdAt: string
  updatedAt: string
  salon?: { id: string; name: string } | null
  branch?: { id: string; name: string } | null
  invitation?: StaffInvitation | null
  history?: Array<{ id: string; previousStatus: StaffApplicationStatus | null; status: StaffApplicationStatus; reason: string | null; createdAt: string; actor?: { firstName: string; lastName?: string | null } | null }>
}

export interface StaffApplicationSummary {
  total: number
  pendingApproval: number
  approved: number
  rejected: number
  changesRequested: number
}

export interface StaffApplicationPage {
  items: StaffApplication[]
  pagination: { page: number; limit: number; total: number; pages: number }
  summary: StaffApplicationSummary
}

export interface GuestOnboardingConfig {
  sections: Array<{ key: string; title: string; required: string[] }>
  options: {
    employmentTypes: string[]
    employmentStatuses: string[]
    salaryTypes: string[]
    paymentFrequencies: string[]
    paymentMethods: string[]
    commissionTypes: string[]
    accountTypes: string[]
    documentTypes: string[]
    services: Array<{ id: string; name: string; baseDuration: number; basePrice: number }>
    categories: Array<{ id: string; name: string }>
    branchSelectionEnabled: boolean
  }
  prefills: { staffName: string | null; email: string | null; phone: string | null; designation: string | null }
}

export interface GuestOnboardingValidation {
  valid: true
  invitationId: string
  expiresAt: string
  applicationStatus: StaffApplicationStatus | null
  applicationId?: string | null
  staffId?: string | null
  submittedAt?: string | null
  reviewedAt?: string | null
  approvedAt?: string | null
  rejectedAt?: string | null
  rejectionReason?: string | null
  changesRequestedReason?: string | null
  salon: { id: string; name: string; logo: string | null; address: unknown }
  branch: { id: string; name: string } | null
  invitedStaff: { name: string | null; email: string | null; phone: string | null; designation: string | null }
  sections: string[]
  branchSelectionEnabled: boolean
  draft?: Record<string, unknown> | null
  completed?: string[]
}

const unwrap = <T,>(payload: unknown): T => {
  const root = payload as { data?: T } | T
  if (root && typeof root === 'object' && 'data' in root) return (root as { data: T }).data
  return root as T
}

export const staffInvitationService = {
  create: async (payload: { staffName?: string; email?: string; phone?: string; branchId?: string | null; designation?: string; expiresInHours?: number; sendEmail?: boolean; sendWhatsApp?: boolean; whatsAppConnectionId?: string; whatsAppTemplateId?: string }) => {
    const response = await apiClient.post('/staff/invitations', payload)
    return unwrap<{ invitationId: string; invitationUrl: string; inviteCode: string; status: StaffInvitationStatus; expiresAt: string; delivery?: { email: string; copyLink: string; whatsAppUrl?: string | null; whatsApp?: { status: string; reason?: string } } }>(response.data)
  },
  list: async (params: { search?: string; branchId?: string; status?: StaffInvitationStatus; page?: number; limit?: number }) => {
    const response = await apiClient.get('/staff/invitations', { params })
    return unwrap<StaffInvitationPage>(response.data)
  },
  get: async (id: string) => {
    const response = await apiClient.get(`/staff/invitations/${id}`)
    return unwrap<StaffInvitation>(response.data)
  },
  resend: async (id: string, options: { sendEmail?: boolean; sendWhatsApp?: boolean } = {}) => {
    const response = await apiClient.post(`/staff/invitations/${id}/resend`, options)
    return unwrap<{ invitationId: string; invitationUrl: string; inviteCode: string; status: StaffInvitationStatus; expiresAt: string; delivery?: { email: string; copyLink: string; whatsAppUrl?: string | null; whatsApp?: { status: string; reason?: string } } }>(response.data)
  },
  revoke: async (id: string) => {
    const response = await apiClient.delete(`/staff/invitations/${id}`)
    return unwrap<StaffInvitation>(response.data)
  },
  validate: async (token: string) => {
    const response = await apiClient.get(`/staff/onboarding/${encodeURIComponent(token)}`)
    return unwrap<GuestOnboardingValidation>(response.data)
  },
  getConfig: async (token: string) => {
    const response = await apiClient.get(`/staff/onboarding/${encodeURIComponent(token)}/config`)
    return unwrap<GuestOnboardingConfig>(response.data)
  },
  saveDraft: async (token: string, payload: Record<string, unknown>) => {
    const response = await apiClient.put(`/staff/onboarding/${encodeURIComponent(token)}/draft`, payload)
    return unwrap<{ invitationId: string; status: string; completed: string[]; savedAt: string }>(response.data)
  },
  uploadDocument: async (token: string, file: File, metadata: { documentType: string; documentNumber?: string; expiryDate?: string }) => {
    const form = new FormData()
    form.append('file', file, file.name)
    form.append('documentType', metadata.documentType)
    if (metadata.documentNumber) form.append('documentNumber', metadata.documentNumber)
    if (metadata.expiryDate) form.append('expiryDate', metadata.expiryDate)
    const response = await apiClient.post(`/staff/onboarding/${encodeURIComponent(token)}/documents`, form, {
      headers: { 'Content-Type': undefined },
      transformRequest: [(data) => data],
    })
    return unwrap<{ id: string; documentType: string; uploadedAt: string }>(response.data)
  },
  submit: async (token: string) => {
    const response = await apiClient.post(`/staff/onboarding/${encodeURIComponent(token)}/submit`)
    return unwrap<{ applicationId: string; submittedAt: string | null; name: string; status: StaffApplicationStatus }>(response.data)
  },
  applications: {
    list: async (params: { search?: string; branchId?: string; status?: StaffApplicationStatus; dateFrom?: string; dateTo?: string; page?: number; limit?: number }) => {
      const response = await apiClient.get('/staff-applications', { params })
      return unwrap<StaffApplicationPage>(response.data)
    },
    get: async (id: string) => {
      const response = await apiClient.get(`/staff-applications/${id}`)
      return unwrap<StaffApplication>(response.data)
    },
    review: async (id: string, action: 'approve' | 'reject' | 'request-changes', payload: { reason?: string; staffRoleId?: string } = {}) => {
      const response = await apiClient.post(`/staff-applications/${id}/${action}`, payload)
      return unwrap<{ id: string; status: StaffApplicationStatus; reviewedAt: string; staffId: string | null }>(response.data)
    },
    downloadDocument: async (applicationId: string, documentId: string) => {
      const response = await apiClient.get(`/staff-applications/${applicationId}/documents/${documentId}`, { responseType: 'blob' })
      return response.data as Blob
    },
  },
}
