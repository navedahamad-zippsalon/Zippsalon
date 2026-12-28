import { useState, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Edit, Loader2, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePermissionContext } from '@/components/PermissionGuard'
import { staffService } from '@/services/staff.service'

const errorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Please try again.'
}

export default function StaffProfile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { hasPermission, isAdmin } = usePermissionContext()
  const [tab, setTab] = useState('overview')
  const detailQuery = useQuery({
    queryKey: ['staff-detail', id],
    queryFn: () => staffService.getStaffById(id!),
    enabled: Boolean(id),
  })
  const completionQuery = useQuery({
    queryKey: ['staff-profile-completion', id],
    queryFn: () => staffService.getProfileCompletion(id!),
    enabled: Boolean(id),
  })
  const bankQuery = useQuery({
    queryKey: ['staff-bank-details', id],
    queryFn: () => staffService.getBankDetails(id!),
    enabled: Boolean(id && (tab === 'bank' || tab === 'overview') && (isAdmin || hasPermission('staff_bank_details.view'))),
  })
  const salaryQuery = useQuery({
    queryKey: ['staff-salary', id],
    queryFn: () => staffService.getSalary(id!),
    enabled: Boolean(id && (tab === 'salary' || tab === 'overview') && (isAdmin || hasPermission('staff.edit'))),
  })
  const commissionQuery = useQuery({
    queryKey: ['staff-commission', id],
    queryFn: () => staffService.getCommission(id!),
    enabled: Boolean(id && (tab === 'commission' || tab === 'overview') && (isAdmin || hasPermission('staff.edit'))),
  })
  const scheduleQuery = useQuery({
    queryKey: ['staff-schedule', id],
    queryFn: () => staffService.getSchedule(id!),
    enabled: Boolean(id && (tab === 'schedule' || tab === 'overview') && (isAdmin || hasPermission('staff.view'))),
  })
  const documentsQuery = useQuery({
    queryKey: ['staff-documents', id],
    queryFn: () => staffService.getDocuments(id!),
    enabled: Boolean(id && tab === 'documents' && (isAdmin || hasPermission('staff.edit'))),
  })
  const attendanceQuery = useQuery({
    queryKey: ['staff-attendance-records', id],
    queryFn: () => staffService.getAttendanceRecords(id!, 1, 20),
    enabled: Boolean(id && tab === 'attendance' && (isAdmin || hasPermission('attendance.view'))),
  })
  const bookingsQuery = useQuery({
    queryKey: ['staff-bookings', id],
    queryFn: () => staffService.getBookings(id!, 1, 20),
    enabled: Boolean(id && tab === 'bookings' && (isAdmin || hasPermission('staff.view'))),
  })
  const performanceQuery = useQuery({
    queryKey: ['staff-performance', id],
    queryFn: () => staffService.getPerformance(id!),
    enabled: Boolean(id && tab === 'performance' && (isAdmin || hasPermission('staff.view'))),
  })

  if (detailQuery.isLoading) return <PageMessage><Loader2 className="mx-auto mb-3 h-6 w-6 animate-spin" />Loading staff profile...</PageMessage>
  if (detailQuery.isError) return <PageMessage error>Unable to load staff profile. {errorMessage(detailQuery.error)}</PageMessage>
  const staff = detailQuery.data
  if (!staff) return <PageMessage error>Staff profile not found.</PageMessage>
  const profile = staff.staffProfile
  const name = `${staff.user.firstName} ${staff.user.lastName || ''}`.trim()
  const image = profile?.profilePhotoUrl || staff.avatar || staff.profileImage || staff.user.avatar
  const completion = completionQuery.data

  return <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Button type="button" variant="ghost" size="icon" onClick={() => navigate('/staff')} aria-label="Back to staff"><ArrowLeft className="h-5 w-5" /></Button>
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-primary/10 text-primary">
            {image ? <img src={image} alt={name} className="h-full w-full object-cover" /> : <UserRound className="h-8 w-8" />}
          </div>
          <div>
            <h1 className="text-2xl font-bold">{name}</h1>
            <p className="text-sm text-muted-foreground">{profile?.designation || staff.designation || staff.role || 'Staff Member'}{staff.employeeId ? ` · ${staff.employeeId}` : ''}</p>
          </div>
        </div>
      </div>
      {(isAdmin || hasPermission('staff.edit')) && <Button onClick={() => navigate(`/staff/${id}/edit`)}><Edit className="mr-2 h-4 w-4" />Edit Staff</Button>}
    </div>

    {completionQuery.isLoading ? <p className="text-sm text-muted-foreground">Loading profile completion...</p> : completionQuery.isError ? <p className="text-sm text-destructive">Unable to load profile completion.</p> : completion && <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-4"><p className="font-medium">Staff Profile: {completion.completionPercentage}% Complete</p><Badge variant="outline">{completion.completedSections.length} completed</Badge></div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${completion.completionPercentage}%` }} /></div>
      <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2"><div><span className="font-medium text-emerald-600">Completed:</span> {completion.completedSections.join(', ') || 'None'}</div><div><span className="font-medium text-amber-600">Pending:</span> {completion.pendingSections.join(', ') || 'None'}</div></div>
    </div>}

    <Tabs value={tab} onValueChange={setTab}>
      <TabsList className="h-auto w-full flex-wrap justify-start gap-1 bg-muted/50 p-1">
        {[
          ['overview', 'Overview'], ['personal', 'Personal'], ['employment', 'Employment'],
          ['professional', 'Professional'], ['bank', 'Bank'], ['salary', 'Salary'],
          ['commission', 'Commission'], ['schedule', 'Schedule'], ['documents', 'Documents'],
          ['attendance', 'Attendance'], ['bookings', 'Bookings'], ['performance', 'Performance'],
        ].map(([value, label]) => <TabsTrigger key={value} value={value}>{label}</TabsTrigger>)}
      </TabsList>

      <TabsContent value="overview" className="mt-4"><Section title="Overview"><InfoGrid items={[
        ['Full name', name], ['Employee ID', profile?.employeeId || staff.employeeId || 'Not generated'],
        ['Mobile', `${staff.user.countryCode ? `+${staff.user.countryCode} ` : ''}${staff.user.phone}`],
        ['Email', staff.user.email], ['Designation', profile?.designation || staff.designation || 'Not set'],
        ['Status', staff.isActive ? 'Active' : 'Inactive'], ['Salon', staff.salon?.name || 'Not set'],
        ['Branch', staff.branch?.name || 'Not applicable'], ['Joining date', profile?.joiningDate?.slice(0, 10) || 'Not set'],
      ]} /></Section></TabsContent>

      <TabsContent value="personal" className="mt-4"><Section title="Personal Details"><InfoGrid items={[
        ['First name', staff.user.firstName], ['Last name', staff.user.lastName || ''],
        ['Email', staff.user.email], ['Mobile', staff.user.phone],
        ['WhatsApp', profile?.whatsappNumber || ''], ['Alternate phone', profile?.alternateMobileNumber || ''],
        ['Address', profile?.address || ''], ['Country', profile?.country || ''],
        ['State', profile?.state || ''], ['City', profile?.city || ''], ['Pincode', profile?.pincode || ''],
        ['Emergency contact', profile?.emergencyContactName || ''], ['Emergency phone', profile?.emergencyContactNumber || ''],
        ['Relationship', profile?.emergencyRelationship || ''],
      ]} /></Section></TabsContent>

      <TabsContent value="employment" className="mt-4"><Section title="Employment"><InfoGrid items={[
        ['Employee ID', profile?.employeeId || staff.employeeId || ''], ['Designation', profile?.designation || staff.designation || ''],
        ['Department', profile?.department || ''], ['Employment type', profile?.employmentType || ''],
        ['Joining date', profile?.joiningDate?.slice(0, 10) || ''], ['Employment status', profile?.employmentStatus || staff.employmentStatus || ''],
        ['Reporting manager', profile?.reportingManagerId || ''], ['Previous company', profile?.previousCompany || ''],
        ['Experience', profile?.experienceYears ? `${profile.experienceYears} years` : ''], ['Job description', profile?.description || ''],
        ['Branch', staff.branch?.name || 'Not applicable'],
      ]} /></Section></TabsContent>

      <TabsContent value="professional" className="mt-4"><Section title="Professional Details"><InfoGrid items={[
        ['Specialization', profile?.specialization || ''], ['Skills', profile?.skills?.join(', ') || ''],
        ['Assigned services', profile?.serviceAssignments?.map((item) => item.service.name).join(', ') || ''],
        ['Qualification', profile?.professionalQualification || ''], ['Certifications', profile?.certifications?.join(', ') || ''],
        ['Languages', profile?.languagesKnown?.join(', ') || ''], ['Bio', profile?.bio || ''],
      ]} /></Section></TabsContent>

      <TabsContent value="bank" className="mt-4">
        {(isAdmin || hasPermission('staff_bank_details.view')) ? <DataSection title="Bank Details" query={bankQuery} render={(bank) => bank ? <InfoGrid items={[['Account holder', bank.accountHolderName], ['Bank', bank.bankName], ['Account number', bank.accountNumber], ['IFSC', bank.ifscCode], ['Account type', bank.accountType || ''], ['Branch', bank.branchName || ''], ['UPI', bank.upiId || '']]} /> : <p className="text-sm text-muted-foreground">No bank details saved.</p>} /> : <ProtectedSection />}
      </TabsContent>
      <TabsContent value="salary" className="mt-4">
        {(isAdmin || hasPermission('staff.edit')) ? <DataSection title="Salary" query={salaryQuery} render={(salary) => salary ? <InfoGrid items={[['Salary type', salary.salaryType], ['Basic salary', salary.basicSalary ?? ''], ['Allowances', salary.allowances ?? ''], ['Incentives', salary.incentives ?? ''], ['Payment frequency', salary.paymentFrequency || ''], ['Payment method', salary.paymentMethod || ''], ['Effective date', salary.effectiveDate?.slice(0, 10) || '']]} /> : <p className="text-sm text-muted-foreground">No salary configuration saved.</p>} /> : <ProtectedSection />}
      </TabsContent>
      <TabsContent value="commission" className="mt-4">
        {(isAdmin || hasPermission('staff.edit')) ? <DataSection title="Commission" query={commissionQuery} render={(commission) => commission ? <div className="space-y-4"><InfoGrid items={[['Enabled', commission.enabled ? 'Yes' : 'No'], ['Commission type', commission.commissionType], ['Default percentage', commission.defaultCommissionPercent ?? ''], ['Default fixed amount', commission.defaultFixedCommission ?? ''], ['Effective date', commission.effectiveDate?.slice(0, 10) || '']]}/>{commission.rules?.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Rule</th><th className="p-2">Type</th><th className="p-2">Value</th></tr></thead><tbody>{(commission.rules as Array<{id?: string; serviceId?: string; categoryId?: string; rateType: string; rate: number}>).map((rule) => <tr key={rule.id || rule.serviceId || rule.categoryId} className="border-b"><td className="p-2">{rule.serviceId || rule.categoryId}</td><td className="p-2">{rule.rateType}</td><td className="p-2">{rule.rate}</td></tr>)}</tbody></table></div> : null}</div> : <p className="text-sm text-muted-foreground">No commission configuration saved.</p>} /> : <ProtectedSection />}
      </TabsContent>
      <TabsContent value="schedule" className="mt-4"><DataSection title="Working Schedule" query={scheduleQuery} render={(schedule) => schedule ? <InfoGrid items={[['Working days', schedule.workingDays?.join(', ') || ''], ['Weekly offs', schedule.weeklyOffDays?.join(', ') || ''], ['Shift', schedule.shiftStartTime && schedule.shiftEndTime ? `${schedule.shiftStartTime} - ${schedule.shiftEndTime}` : ''], ['Break', schedule.breakStartTime && schedule.breakEndTime ? `${schedule.breakStartTime} - ${schedule.breakEndTime}` : ''], ['Appointment availability', schedule.appointmentAvailability ? 'Enabled' : 'Disabled'], ['Leave eligibility', schedule.leaveEligibility ? 'Yes' : 'No'], ['Maximum daily bookings', schedule.maximumDailyBookings ?? '']]} /> : <p className="text-sm text-muted-foreground">No working schedule saved.</p>} /></TabsContent>

      <TabsContent value="documents" className="mt-4">
        {isAdmin || hasPermission('staff.edit') ? (
          <DataSection title="Documents" query={documentsQuery} render={(documents) => (
            documents?.length ? (
              <div className="space-y-3">
                {(documents as Array<{id: string; originalFileName: string; documentType: string; verificationStatus: string; expiryDate?: string}>).map((document) => (
                  <div key={document.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                    <div>
                      <p className="font-medium">{document.originalFileName}</p>
                      <p className="text-muted-foreground">{document.documentType} · {document.verificationStatus} · Expiry: {document.expiryDate?.slice(0, 10) || 'None'}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={async () => {
                      try {
                        const blob = await staffService.downloadDocument(id!, document.id)
                        window.open(URL.createObjectURL(blob), '_blank', 'noopener,noreferrer')
                      } catch (error) {
                        window.alert(errorMessage(error))
                      }
                    }}>Preview</Button>
                  </div>
                ))}
              </div>
            ) : <p className="text-sm text-muted-foreground">No documents uploaded.</p>
          )} />
        ) : <ProtectedSection />}
      </TabsContent>

      <TabsContent value="attendance" className="mt-4">
        <DataSection title="Attendance" query={attendanceQuery} render={(result) => (
          result?.items?.length
            ? <SimpleRows rows={(result.items as Array<{date: string; status: string}>).map((item) => [item.date, item.status])} headers={['Date', 'Status']} />
            : <p className="text-sm text-muted-foreground">No attendance records.</p>
        )} />
      </TabsContent>
      <TabsContent value="bookings" className="mt-4">
        <DataSection title="Bookings" query={bookingsQuery} render={(result) => (
          result?.items?.length
            ? <SimpleRows rows={result.items.map((item: Record<string, unknown>) => [String(item.bookingDate || item.date || ''), String(item.status || ''), String(item.id || '')])} headers={['Date', 'Status', 'Booking']} />
            : <p className="text-sm text-muted-foreground">No bookings found.</p>
        )} />
      </TabsContent>
      <TabsContent value="performance" className="mt-4">
        <DataSection title="Performance" query={performanceQuery} render={(performance) => (
          <InfoGrid items={[
            ['Completed revenue', String(performance.completedRevenue ?? '')],
            ['Completed bookings', String(performance.completedBookings ?? '')],
            ['Total bookings', String(performance.bookings ?? '')],
            ['Rating', String(performance.rating ?? '')],
            ['Reviews', String(performance.reviewCount ?? '')],
            ['Attendance', `${performance.attendancePercentage ?? 0}%`],
          ]} />
        )} />
      </TabsContent>
    </Tabs>
  </main>
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="rounded-xl border border-border bg-card p-5 sm:p-6"><h2 className="mb-4 text-lg font-semibold">{title}</h2>{children}</section>
}

function InfoGrid({ items }: { items: Array<[string, string | number]> }) {
  return <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{items.map(([label, value]) => <div key={label} className="rounded-lg bg-muted/40 p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-medium">{value || '—'}</dd></div>)}</dl>
}

function SimpleRows({ rows, headers }: { rows: string[][]; headers: string[] }) {
  return <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left">{headers.map((header) => <th key={header} className="p-2">{header}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index} className="border-b">{row.map((value, valueIndex) => <td key={valueIndex} className="p-2">{value}</td>)}</tr>)}</tbody></table></div>
}

function DataSection({ title, query, render }: { title: string; query: { isLoading: boolean; isError: boolean; error?: unknown; data?: unknown }; render: (data: any) => ReactNode }) {
  return <Section title={title}>{query.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading...</p> : query.isError ? <p className="text-sm text-destructive">Unable to load {title.toLowerCase()}. {errorMessage(query.error)}</p> : render(query.data)}</Section>
}

function ProtectedSection() {
  return <Section title="Restricted Information"><p className="text-sm text-muted-foreground">You do not have permission to view this section.</p></Section>
}

function PageMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`mx-auto max-w-4xl p-8 text-center ${error ? 'text-destructive' : 'text-muted-foreground'}`}>{children}</div>
}
