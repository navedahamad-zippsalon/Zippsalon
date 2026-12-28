import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, ChevronLeft, ChevronRight, Download, Eye, FileText, Loader2, RotateCcw, Search, ShieldCheck, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { useSalonBranchFilter } from '@/hooks/useSalonBranchFilter'
import { staffInvitationService, type StaffApplication, type StaffApplicationStatus } from '@/services/staff-invitation.service'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

type ReviewAction = 'approve' | 'reject' | 'request-changes'

const STATUSES: StaffApplicationStatus[] = ['DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED']
const statusLabel = (status: StaffApplicationStatus) => status === 'PENDING_APPROVAL' || status === 'SUBMITTED'
  ? 'Pending approval'
  : status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase())
const statusStyle = (status: StaffApplicationStatus) => {
  if (status === 'APPROVED') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
  if (status === 'REJECTED') return 'border-destructive/30 bg-destructive/10 text-destructive'
  if (status === 'PENDING_APPROVAL' || status === 'SUBMITTED') return 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400'
  if (status === 'CHANGES_REQUESTED') return 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400'
  return 'border-border bg-muted text-muted-foreground'
}

const asObject = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
const displayValue = (value: unknown) => {
  if (value === null || value === undefined || value === '') return '—'
  if (Array.isArray(value)) return value.map((item) => String(item)).join(', ') || '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'object') return '—'
  return String(value)
}
const formatDate = (value?: string | null, withTime = false) => {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString(undefined, withTime ? undefined : { dateStyle: 'medium' })
}
const applicationName = (application: StaffApplication) => {
  const personal = asObject(asObject(application.data).personal)
  const name = [personal.firstName, personal.lastName].filter(Boolean).map(String).join(' ').trim()
  return name || application.invitation?.staffName || 'Applicant'
}
const applicationEmail = (application: StaffApplication) => {
  const personal = asObject(asObject(application.data).personal)
  return String(personal.email || application.invitation?.staffEmail || '—')
}
const applicationPhone = (application: StaffApplication) => {
  const personal = asObject(asObject(application.data).personal)
  return String(personal.phone || application.invitation?.staffPhone || '—')
}
const errorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the request.'
}

export default function StaffApplicationsManagement() {
  const queryClient = useQueryClient()
  const { hasPermission, roles } = usePermissionContext()
  const isAdmin = roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(String(role).toUpperCase()))
  const canApprove = isAdmin || hasPermission('staff.create')
  const canEdit = isAdmin || hasPermission('staff.edit')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [status, setStatus] = useState<StaffApplicationStatus | ''>('')
  const [branchId, setBranchId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [page, setPage] = useState(1)
  const [selectedId, setSelectedId] = useState('')
  const [reviewAction, setReviewAction] = useState<ReviewAction | null>(null)
  const [reviewReason, setReviewReason] = useState('')
  const [showBankDetails, setShowBankDetails] = useState(false)
  const { branchOptions } = useSalonBranchFilter()

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(timer)
  }, [search])

  const listQuery = useQuery({
    queryKey: ['staff-applications', debouncedSearch, status, branchId, dateFrom, dateTo, page],
    queryFn: () => staffInvitationService.applications.list({
      search: debouncedSearch || undefined,
      status: status || undefined,
      branchId: branchId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      page,
      limit: 20,
    }),
    retry: 1,
  })
  const detailQuery = useQuery({
    queryKey: ['staff-application', selectedId],
    queryFn: () => staffInvitationService.applications.get(selectedId),
    enabled: Boolean(selectedId),
    retry: 1,
  })
  const applications = listQuery.data?.items || []
  const summary = listQuery.data?.summary
  const selectedApplication = detailQuery.data
  const isPendingReview = selectedApplication?.status === 'PENDING_APPROVAL' || selectedApplication?.status === 'SUBMITTED'

  const reviewMutation = useMutation({
    mutationFn: ({ id, action, reason }: { id: string; action: ReviewAction; reason?: string }) =>
      staffInvitationService.applications.review(id, action, { reason }),
    onSuccess: async (result, variables) => {
      const labels: Record<ReviewAction, string> = {
        approve: 'Staff approved successfully.',
        reject: 'Application rejected successfully.',
        'request-changes': 'Additional information requested.',
      }
      toast.success(labels[variables.action])
      setReviewAction(null)
      setReviewReason('')
      setShowBankDetails(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['staff-applications'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-application', variables.id] }),
        queryClient.invalidateQueries({ queryKey: ['staff'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-live-availability'] }),
        queryClient.invalidateQueries({ queryKey: ['attendance'] }),
        queryClient.invalidateQueries({ queryKey: ['attendance-my-salons'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-attendance-records'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-bookings'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-salary'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-commission'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staff-schedule-staff'] }),
        queryClient.invalidateQueries({ queryKey: ['booking-form-availability'] }),
        queryClient.invalidateQueries({ queryKey: ['public-direct-availability'] }),
        queryClient.invalidateQueries({ queryKey: ['public-direct-staff'] }),
      ])
      if (result.staffId) await queryClient.invalidateQueries({ queryKey: ['staff', result.staffId] })
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const visiblePages = useMemo(() => {
    const pages = listQuery.data?.pagination.pages || 1
    return Array.from({ length: Math.min(5, pages) }, (_, index) => Math.max(1, Math.min(page - 2, pages - 4)) + index)
  }, [listQuery.data?.pagination.pages, page])

  const clearFilters = () => {
    setSearch('')
    setStatus('')
    setBranchId('')
    setDateFrom('')
    setDateTo('')
    setPage(1)
  }
  const closeDetails = () => {
    if (reviewMutation.isPending) return
    setSelectedId('')
    setReviewAction(null)
    setReviewReason('')
    setShowBankDetails(false)
  }

  const review = (action: ReviewAction) => {
    if (!selectedApplication || reviewMutation.isPending) return
    if (action !== 'approve' && !reviewReason.trim()) {
      toast.error(action === 'reject' ? 'Provide a rejection reason.' : 'Provide instructions for the applicant.')
      return
    }
    reviewMutation.mutate({
      id: selectedApplication.id,
      action,
      ...(action !== 'approve' ? { reason: reviewReason.trim() } : {}),
    })
  }

  const downloadDocument = async (documentId: string, fileName: string) => {
    if (!selectedApplication) return
    try {
      const blob = await staffInvitationService.applications.downloadDocument(selectedApplication.id, documentId)
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName || 'staff-document'
      anchor.rel = 'noopener'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold">Staff applications</h2>
          <p className="mt-1 text-sm text-muted-foreground">Review onboarding submissions and manage approvals.</p>
        </div>
        <Button type="button" variant="outline" onClick={() => void listQuery.refetch()} disabled={listQuery.isFetching}>
          <RotateCcw className={`mr-2 h-4 w-4 ${listQuery.isFetching ? 'animate-spin' : ''}`} />
          Refresh
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { label: 'Total applications', value: summary?.total },
          { label: 'Pending approval', value: summary?.pendingApproval },
          { label: 'Approved', value: summary?.approved },
          { label: 'Rejected', value: summary?.rejected },
          { label: 'Changes requested', value: summary?.changesRequested },
        ].map((item) => (
          <Card key={item.label}>
            <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-muted-foreground">{item.label}</CardTitle></CardHeader>
            <CardContent><p className="text-2xl font-semibold tabular-nums">{item.value ?? '—'}</p></CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <div className="relative sm:col-span-2 xl:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1) }} placeholder="Search name, email, or mobile" className="pl-9" />
            </div>
            <select aria-label="Filter applications by status" value={status} onChange={(event) => { setStatus(event.target.value as StaffApplicationStatus | ''); setPage(1) }} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">All statuses</option>
              {STATUSES.map((item) => <option key={item} value={item}>{statusLabel(item)}</option>)}
            </select>
            <select aria-label="Filter applications by branch" value={branchId} onChange={(event) => { setBranchId(event.target.value); setPage(1) }} className="h-10 rounded-md border border-input bg-background px-3 text-sm">
              <option value="">All branches</option>
              {branchOptions.map((branch) => <option key={branch.value} value={branch.value}>{branch.label}</option>)}
            </select>
            <Input aria-label="Submitted from" type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} />
            <Input aria-label="Submitted through" type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} />
          </div>
          <div className="flex justify-end">
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} disabled={!search && !status && !branchId && !dateFrom && !dateTo}>Clear filters</Button>
          </div>

          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Staff member</TableHead><TableHead>Mobile</TableHead><TableHead>Branch</TableHead>
                  <TableHead>Designation</TableHead><TableHead>Submitted</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listQuery.isLoading ? Array.from({ length: 5 }, (_, index) => (
                  <TableRow key={index}><TableCell colSpan={7}><div className="h-5 animate-pulse rounded bg-muted" /></TableCell></TableRow>
                )) : listQuery.isError ? (
                  <TableRow><TableCell colSpan={7} className="py-10 text-center">
                    <p role="alert" className="mb-3 text-sm text-destructive">{errorMessage(listQuery.error)}</p>
                    <Button type="button" size="sm" variant="outline" onClick={() => void listQuery.refetch()}>Retry</Button>
                  </TableCell></TableRow>
                ) : applications.length === 0 ? (
                  <TableRow><TableCell colSpan={7} className="py-12 text-center">
                    <UserRound className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
                    <p className="font-medium">No staff applications found</p>
                    <p className="mt-1 text-sm text-muted-foreground">Applications will appear here after an invitee submits their onboarding form.</p>
                  </TableCell></TableRow>
                ) : applications.map((application) => {
                  const employment = asObject(asObject(application.data).employment)
                  return (
                    <TableRow key={application.id}>
                      <TableCell className="min-w-52">
                        <p className="font-medium">{applicationName(application)}</p>
                        <p className="text-xs text-muted-foreground">{applicationEmail(application)}</p>
                      </TableCell>
                      <TableCell>{applicationPhone(application)}</TableCell>
                      <TableCell>{application.branch?.name || application.salon?.name || '—'}</TableCell>
                      <TableCell>{displayValue(employment.designation || employment.jobRole || application.invitation?.designation)}</TableCell>
                      <TableCell>{formatDate(application.submittedAt, true)}</TableCell>
                      <TableCell><Badge variant="outline" className={statusStyle(application.status)}>{statusLabel(application.status)}</Badge></TableCell>
                      <TableCell className="text-right">
                        <Button type="button" size="sm" variant="outline" onClick={() => { setSelectedId(application.id); setShowBankDetails(false) }}>
                          <Eye className="mr-2 h-4 w-4" />View
                        </Button>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
          {listQuery.data && (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">Showing {applications.length} of {listQuery.data.pagination.total} applications</p>
              <div className="flex items-center justify-end gap-1">
                <Button type="button" variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1 || listQuery.isFetching} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft className="h-4 w-4" /></Button>
                {visiblePages.map((pageNumber) => <Button key={pageNumber} type="button" variant={page === pageNumber ? 'default' : 'outline'} size="sm" aria-current={page === pageNumber ? 'page' : undefined} onClick={() => setPage(pageNumber)} disabled={listQuery.isFetching}>{pageNumber}</Button>)}
                <Button type="button" variant="outline" size="icon" aria-label="Next page" disabled={page >= (listQuery.data.pagination.pages || 1) || listQuery.isFetching} onClick={() => setPage((current) => current + 1)}><ChevronRight className="h-4 w-4" /></Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(selectedId)} onOpenChange={(open) => { if (!open) closeDetails() }}>
        <DialogContent className="max-w-5xl">
          {detailQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 p-12 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" />Loading application details...</div>
          ) : detailQuery.isError || !selectedApplication ? (
            <div className="space-y-3 py-6 text-center">
              <p role="alert" className="text-sm text-destructive">{detailQuery.isError ? errorMessage(detailQuery.error) : 'Application details are unavailable.'}</p>
              <Button type="button" variant="outline" onClick={() => void detailQuery.refetch()}>Retry</Button>
            </div>
          ) : (
            <>
              <DialogHeader className="pr-8">
                <div className="flex flex-wrap items-center gap-3">
                  <DialogTitle className="text-xl">{applicationName(selectedApplication)}</DialogTitle>
                  <Badge variant="outline" className={statusStyle(selectedApplication.status)}>{statusLabel(selectedApplication.status)}</Badge>
                </div>
                <DialogDescription>{applicationEmail(selectedApplication)} · {applicationPhone(selectedApplication)} · {selectedApplication.branch?.name || selectedApplication.salon?.name || '—'}</DialogDescription>
              </DialogHeader>

              <div className="max-h-[65vh] space-y-4 overflow-y-auto pr-1">
                {selectedApplication.status === 'CHANGES_REQUESTED' && selectedApplication.changesRequestedReason && (
                  <div className="rounded-lg border border-blue-500/30 bg-blue-500/5 p-4">
                    <p className="font-semibold text-blue-800 dark:text-blue-300">Changes requested</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{selectedApplication.changesRequestedReason}</p>
                  </div>
                )}
                {selectedApplication.status === 'REJECTED' && selectedApplication.rejectionReason && (
                  <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                    <p className="font-semibold text-destructive">Rejection reason</p>
                    <p className="mt-1 whitespace-pre-wrap text-sm">{selectedApplication.rejectionReason}</p>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Info label="Application ID" value={selectedApplication.id} />
                  <Info label="Submitted" value={formatDate(selectedApplication.submittedAt, true)} />
                  <Info label="Reviewed" value={formatDate(selectedApplication.reviewedAt, true)} />
                  <Info label="Salon / branch" value={`${selectedApplication.salon?.name || '—'}${selectedApplication.branch?.name ? ` / ${selectedApplication.branch.name}` : ''}`} />
                </div>
                <ApplicationSection title="Personal information">
                  {(() => {
                    const personal = asObject(asObject(selectedApplication.data).personal)
                    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Info label="Name" value={applicationName(selectedApplication)} />
                      <Info label="Email" value={applicationEmail(selectedApplication)} />
                      <Info label="Mobile" value={applicationPhone(selectedApplication)} />
                      <Info label="Gender" value={displayValue(personal.gender)} />
                      <Info label="Date of birth" value={formatDate(typeof personal.dateOfBirth === 'string' ? personal.dateOfBirth : null)} />
                      <Info label="Address" value={[personal.address, personal.city, personal.state, personal.country, personal.pincode].filter(Boolean).join(', ')} />
                      {typeof personal.profilePhotoUrl === 'string' && <img src={personal.profilePhotoUrl} alt="Applicant profile" className="h-24 w-24 rounded-full object-cover" />}
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Employment information">
                  {(() => {
                    const employment = asObject(asObject(selectedApplication.data).employment)
                    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Info label="Employee ID" value={displayValue(employment.employeeId)} />
                      <Info label="Designation" value={displayValue(employment.designation || employment.jobRole)} />
                      <Info label="Department" value={displayValue(employment.department)} />
                      <Info label="Branch" value={selectedApplication.branch?.name || selectedApplication.salon?.name || '—'} />
                      <Info label="Joining date" value={formatDate(typeof employment.joiningDate === 'string' ? employment.joiningDate : null)} />
                      <Info label="Employment type" value={displayValue(employment.employmentType)} />
                      <Info label="Experience" value={displayValue(employment.experienceYears)} />
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Professional details">
                  {(() => {
                    const professional = asObject(asObject(selectedApplication.data).professional)
                    return <div className="grid gap-3 sm:grid-cols-2">
                      <Info label="Experience" value={displayValue(asObject(selectedApplication.data).employment && asObject(asObject(selectedApplication.data).employment).experienceYears)} />
                      <Info label="Specialization" value={displayValue(professional.specialization)} />
                      <Info label="Skills" value={displayValue(professional.skills)} />
                      <Info label="Certifications" value={displayValue(professional.certifications)} />
                      <Info label="Languages" value={displayValue(professional.languagesKnown)} />
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Bank details">
                  {(() => {
                    const bank = asObject(asObject(selectedApplication.data).bankDetails)
                    const rawAccountNumber = displayValue(bank.accountNumber)
                    const accountNumber = showBankDetails ? rawAccountNumber : rawAccountNumber === '—' ? '—' : `••••${rawAccountNumber.slice(-4)}`
                    return <div className="space-y-3">
                      <div className="flex justify-end">
                        {canEdit && <Button type="button" variant="outline" size="sm" onClick={() => setShowBankDetails((value) => !value)}>{showBankDetails ? 'Hide account number' : 'Show account number'}</Button>}
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <Info label="Bank name" value={displayValue(bank.bankName)} />
                        <Info label="Account holder" value={displayValue(bank.accountHolderName)} />
                        <Info label="Account number" value={accountNumber} />
                        <Info label="IFSC code" value={displayValue(bank.ifscCode)} />
                        <Info label="Account type" value={displayValue(bank.accountType)} />
                      </div>
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Salary and commission">
                  {(() => {
                    const data = asObject(selectedApplication.data)
                    const salary = asObject(data.salary)
                    const commission = asObject(data.commission)
                    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Info label="Salary type" value={displayValue(salary.salaryType)} />
                      <Info label="Fixed salary" value={displayValue(salary.basicSalary)} />
                      <Info label="Allowances" value={displayValue(salary.allowances)} />
                      <Info label="Incentives" value={displayValue(salary.incentives)} />
                      <Info label="Commission type" value={displayValue(commission.commissionType)} />
                      <Info label="Commission" value={displayValue(commission.defaultCommissionPercent ?? commission.defaultFixedCommission)} />
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Working schedule">
                  {(() => {
                    const schedule = asObject(asObject(selectedApplication.data).schedule)
                    return <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      <Info label="Working days" value={displayValue(schedule.workingDays)} />
                      <Info label="Weekly off" value={displayValue(schedule.weeklyOffDays)} />
                      <Info label="Shift" value={`${displayValue(schedule.shiftStartTime)} – ${displayValue(schedule.shiftEndTime)}`} />
                      <Info label="Break" value={`${displayValue(schedule.breakStartTime)} – ${displayValue(schedule.breakEndTime)}`} />
                    </div>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Documents">
                  {(() => {
                    const documentEntries = Array.isArray(asObject(selectedApplication.data).documents)
                      ? asObject(selectedApplication.data).documents as Array<{ id?: string; documentType?: string }>
                      : []
                    return documentEntries.length
                      ? documentEntries.map((document) => {
                        const file = selectedApplication.invitation?.documents?.find((item) => item.id === document.id)
                        if (!document.id) return null
                        return <div key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                          <span className="inline-flex items-center gap-2 text-sm"><FileText className="h-4 w-4 text-muted-foreground" />{file?.originalFileName || document.documentType || 'Application document'}</span>
                          <Button type="button" variant="outline" size="sm" onClick={() => void downloadDocument(document.id!, file?.originalFileName || 'staff-document')}>
                            <Download className="mr-2 h-4 w-4" />Preview / Download
                          </Button>
                        </div>
                      })
                      : <p className="text-sm text-muted-foreground">No documents uploaded.</p>
                  })()}
                </ApplicationSection>
                <ApplicationSection title="Application timeline">
                  {(selectedApplication.history || []).length === 0 ? <p className="text-sm text-muted-foreground">No review history yet.</p> : (
                    <ol className="space-y-3">
                      {selectedApplication.history?.map((item) => (
                        <li key={item.id} className="flex gap-3">
                          <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{statusLabel(item.status)}{item.actor ? ` · ${[item.actor.firstName, item.actor.lastName].filter(Boolean).join(' ')}` : ''}</p>
                            <p className="text-xs text-muted-foreground">{formatDate(item.createdAt, true)}</p>
                            {item.reason && <p className="mt-1 whitespace-pre-wrap text-sm">{item.reason}</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </ApplicationSection>
                {selectedApplication.status === 'APPROVED' && selectedApplication.staffId && (
                  <a href={`/staff/${selectedApplication.staffId}`} className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
                    <CheckCircle2 className="h-4 w-4" />View active staff profile
                  </a>
                )}
              </div>

              <DialogFooter className="flex-wrap border-t pt-4 sm:justify-between">
                <Button type="button" variant="outline" onClick={closeDetails} disabled={reviewMutation.isPending}>Close</Button>
                {isPendingReview && (
                  <div className="flex flex-wrap gap-2">
                    {canEdit && <Button type="button" variant="outline" disabled={reviewMutation.isPending} onClick={() => setReviewAction('request-changes')}>Request changes</Button>}
                    {canEdit && <Button type="button" variant="destructive" disabled={reviewMutation.isPending} onClick={() => setReviewAction('reject')}>Reject</Button>}
                    {canApprove && <Button type="button" disabled={reviewMutation.isPending} onClick={() => setReviewAction('approve')}><ShieldCheck className="mr-2 h-4 w-4" />Approve application</Button>}
                  </div>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reviewAction)} onOpenChange={(open) => { if (!open && !reviewMutation.isPending) { setReviewAction(null); setReviewReason('') } }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{reviewAction === 'approve' ? 'Approve application?' : reviewAction === 'reject' ? 'Reject application' : 'Request changes'}</DialogTitle>
            <DialogDescription>
              {reviewAction === 'approve'
                ? 'Approval activates the applicant as a staff member in the selected salon or branch. The existing staff record will be used.'
                : reviewAction === 'reject'
                  ? 'Provide a reason so the applicant understands the decision.'
                  : 'List the corrections the applicant needs to make before resubmitting.'}
            </DialogDescription>
          </DialogHeader>
          {reviewAction !== 'approve' && (
            <div className="space-y-2">
              <Label htmlFor="application-review-reason">{reviewAction === 'reject' ? 'Rejection reason' : 'Requested changes'}</Label>
              <Textarea id="application-review-reason" value={reviewReason} maxLength={2000} onChange={(event) => setReviewReason(event.target.value)} placeholder="Enter clear instructions..." />
              <p className="text-right text-xs text-muted-foreground">{reviewReason.length}/2000</p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setReviewAction(null)} disabled={reviewMutation.isPending}>Cancel</Button>
            <Button
              type="button"
              variant={reviewAction === 'reject' ? 'destructive' : 'default'}
              disabled={reviewMutation.isPending || (reviewAction !== 'approve' && !reviewReason.trim())}
              onClick={() => reviewAction && review(reviewAction)}
            >
              {reviewMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {reviewMutation.isPending ? 'Processing...' : reviewAction === 'approve' ? 'Confirm approval' : reviewAction === 'reject' ? 'Confirm rejection' : 'Send request'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function ApplicationSection({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="rounded-lg border">
    <h3 className="border-b bg-muted/30 px-4 py-3 text-sm font-semibold">{title}</h3>
    <div className="space-y-3 p-4">{children}</div>
  </section>
}

function Info({ label, value }: { label: string; value: unknown }) {
  return <div className="min-w-0">
    <p className="text-xs font-medium text-muted-foreground">{label}</p>
    <p className="mt-1 break-words text-sm">{displayValue(value)}</p>
  </div>
}
