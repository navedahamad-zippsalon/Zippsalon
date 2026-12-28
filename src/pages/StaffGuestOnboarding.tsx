import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Trash2, Upload, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { staffInvitationService, type GuestOnboardingConfig, type GuestOnboardingValidation } from '@/services/staff-invitation.service'

const KEYS = ['personal', 'employment', 'professional', 'bank', 'salaryCommission', 'schedule', 'documents', 'access'] as const
type SectionKey = typeof KEYS[number]

type Draft = {
  personal: Record<string, unknown>
  employment: Record<string, unknown>
  professional: Record<string, unknown>
  bankDetails: Record<string, unknown>
  salary: Record<string, unknown>
  commission: Record<string, unknown>
  schedule: Record<string, unknown>
  documents: Array<{ id: string; documentType: string; fileName?: string; mimeType?: string }>
  access: { requestAccountAccess: boolean }
}

const blankDraft = (): Draft => ({
  personal: {},
  employment: {},
  professional: { skills: [], serviceIds: [], serviceCategoryIds: [], certifications: [], languagesKnown: [] },
  bankDetails: {},
  salary: {},
  commission: { enabled: false, rules: [] },
  schedule: { workingDays: [], weeklyOffDays: [], leaveEligibility: true, appointmentAvailability: true, isActive: true },
  documents: [],
  access: { requestAccountAccess: false },
})

const errorMessage = (error: unknown) => {
  const response = (error as {
    response?: {
      data?: {
        message?: string
        errors?: Array<{ field?: unknown; message?: unknown }>
      }
    }
    message?: string
  })?.response
  const validationDetails = response?.data?.errors
    ?.filter((item) => typeof item.message === 'string')
    .slice(0, 3)
    .map((item) => `${typeof item.field === 'string' ? `${item.field}: ` : ''}${item.message}`)
    .join(' ')
  return validationDetails || response?.data?.message || (error as { message?: string })?.message || 'Unable to complete the request.'
}
const retryTransientError = (failureCount: number, error: unknown) => {
  const status = (error as { response?: { status?: number } })?.response?.status
  return failureCount < 1 && (status === undefined || status === 408 || status >= 500)
}

const mergeDraft = (base: Draft, saved: Record<string, unknown>): Draft => {
  const result = blankDraft()
  for (const key of Object.keys(base) as Array<keyof Draft>) {
    const value = saved[key]
    if (key === 'documents' && Array.isArray(value)) result.documents = value as Draft['documents']
    else if (key === 'access' && value && typeof value === 'object') result.access = value as Draft['access']
    else if (value && typeof value === 'object' && !Array.isArray(value)) result[key] = { ...base[key], ...value } as never
  }
  return result
}

export default function StaffGuestOnboarding() {
  const { token = '' } = useParams()
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState<Draft>(blankDraft)
  const [completed, setCompleted] = useState<SectionKey[]>([])
  const [hydratedData, setHydratedData] = useState<GuestOnboardingValidation | null>(null)
  const [success, setSuccess] = useState<{ applicationId: string; submittedAt: string | null; name: string; status: string } | null>(null)
  const [documentProgress, setDocumentProgress] = useState<Record<string, number>>({})
  const [documentType, setDocumentType] = useState('OTHER')
  const [documentPreviews, setDocumentPreviews] = useState<Record<string, { url: string; mimeType: string; fileName: string }>>({})
  const [uploading, setUploading] = useState(false)
  const documentPreviewUrls = useRef(new Set<string>())

  const validationQuery = useQuery({
    queryKey: ['staff-onboarding-validation', token],
    queryFn: () => staffInvitationService.validate(token),
    retry: retryTransientError,
  })
  const configQuery = useQuery({
    queryKey: ['staff-onboarding-config', token],
    queryFn: () => staffInvitationService.getConfig(token),
    enabled: Boolean(validationQuery.data && (!validationQuery.data.applicationStatus || ['DRAFT', 'CHANGES_REQUESTED'].includes(validationQuery.data.applicationStatus))),
    retry: retryTransientError,
  })

  useEffect(() => () => {
    documentPreviewUrls.current.forEach((url) => URL.revokeObjectURL(url))
    documentPreviewUrls.current.clear()
  }, [])

  if (validationQuery.data && validationQuery.data !== hydratedData) {
    const invited = validationQuery.data.invitedStaff
    const restored = mergeDraft(blankDraft(), (validationQuery.data.draft || {}) as Record<string, unknown>)
    restored.personal = {
      firstName: String(restored.personal.firstName ?? invited.name?.split(' ')[0] ?? ''),
      lastName: String(restored.personal.lastName ?? invited.name?.split(' ').slice(1).join(' ') ?? ''),
      phone: String(restored.personal.phone ?? invited.phone ?? ''),
      email: String(restored.personal.email ?? invited.email ?? ''),
      gender: String(restored.personal.gender ?? ''),
      dateOfBirth: String(restored.personal.dateOfBirth ?? ''),
    }
    restored.employment = {
      designation: String(restored.employment.designation ?? invited.designation ?? ''),
      employmentStatus: String(restored.employment.employmentStatus ?? 'ACTIVE'),
    }
    setDraft(restored)
    setCompleted((validationQuery.data.completed || []).filter((section): section is SectionKey => KEYS.includes(section as SectionKey)))
    setHydratedData(validationQuery.data)
  }

  const saveMutation = useMutation({
    mutationFn: (nextCompleted: SectionKey[]) => staffInvitationService.saveDraft(token, { ...draft, completed: nextCompleted }),
    onSuccess: (result) => {
      setCompleted(result.completed.filter((section): section is SectionKey => KEYS.includes(section as SectionKey)))
      toast.success('Progress saved.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const submitMutation = useMutation({
    mutationFn: async () => {
      await staffInvitationService.saveDraft(token, { ...draft, completed })
      return staffInvitationService.submit(token)
    },
    onSuccess: (result) => {
      setSuccess(result)
      toast.success('Staff onboarding submitted.')
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const update = (section: keyof Draft, patch: Record<string, unknown>) => {
    setDraft((current) => ({
      ...current,
      [section]: section === 'access'
        ? patch
        : section === 'documents'
          ? patch
          : { ...(current[section] as Record<string, unknown>), ...patch },
    }))
  }

  const setArrayValue = (section: 'professional', key: 'skills' | 'serviceIds' | 'serviceCategoryIds' | 'certifications' | 'languagesKnown', value: string) => {
    const current = draft.professional[key] as string[] || []
    update(section, { [key]: current.includes(value) ? current.filter((item) => item !== value) : [...current, value] })
  }

  const uploadDocument = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length) return
    setUploading(true)
    for (const file of files) {
      if (!['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        toast.error(`${file.name}: use PDF, JPEG or PNG up to 10 MB.`)
        continue
      }
      setDocumentProgress((current) => ({ ...current, [file.name]: 10 }))
      try {
        const uploaded = await staffInvitationService.uploadDocument(token, file, { documentType })
        const previewUrl = URL.createObjectURL(file)
        documentPreviewUrls.current.add(previewUrl)
        setDocumentPreviews((current) => ({ ...current, [uploaded.id]: { url: previewUrl, mimeType: file.type, fileName: file.name } }))
        setDraft((current) => ({ ...current, documents: [...current.documents, { id: uploaded.id, documentType: uploaded.documentType, fileName: file.name, mimeType: file.type }] }))
        setDocumentProgress((current) => ({ ...current, [file.name]: 100 }))
      } catch (error) {
        toast.error(`${file.name}: ${errorMessage(error)}`)
        setDocumentProgress((current) => ({ ...current, [file.name]: 0 }))
      }
    }
    setUploading(false)
  }

  const validateSubmission = () => {
    if (!String(draft.personal.firstName || '').trim()) {
      setStep(0)
      toast.error('First name is required.')
      return false
    }
    const phone = String(draft.personal.phone || '').replace(/\D/g, '')
    if (phone.length < 7 || phone.length > 15) {
      setStep(0)
      toast.error('Enter a valid mobile number.')
      return false
    }
    const email = String(draft.personal.email || '').trim()
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStep(0)
      toast.error('Enter a valid email address.')
      return false
    }
    if (!draft.employment.joiningDate) {
      setStep(1)
      toast.error('Joining date is required.')
      return false
    }
    const salaryConfigured = Object.values(draft.salary).some((value) =>
      value !== undefined && value !== null && (typeof value !== 'string' || value.trim() !== ''),
    )
    if (salaryConfigured && !draft.salary.salaryType) {
      setStep(4)
      toast.error('Select a salary type or clear the salary details.')
      return false
    }
    if (salaryConfigured && !draft.salary.effectiveDate) {
      setStep(4)
      toast.error('Enter the salary effective date.')
      return false
    }
    if (draft.commission.enabled && !draft.commission.commissionType) {
      setStep(4)
      toast.error('Select a commission type.')
      return false
    }
    if (draft.commission.enabled && !draft.commission.effectiveDate) {
      setStep(4)
      toast.error('Enter the commission effective date.')
      return false
    }
    const account = draft.bankDetails.accountNumber
    const confirm = draft.bankDetails.confirmAccountNumber
    if (account && account !== confirm) {
      setStep(3)
      toast.error('Bank account numbers do not match.')
      return false
    }
    return true
  }

  const validateStep = () => {
    if (step === 0) {
      if (!String(draft.personal.firstName || '').trim()) {
        toast.error('First name is required.')
        return false
      }
      const phone = String(draft.personal.phone || '').replace(/\D/g, '')
      if (phone.length < 7 || phone.length > 15) {
        toast.error('Enter a valid mobile number.')
        return false
      }
      const email = String(draft.personal.email || '').trim()
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        toast.error('Enter a valid email address.')
        return false
      }
    }
    if (step === 1 && !draft.employment.joiningDate) {
      toast.error('Joining date is required.')
      return false
    }
    if (step === 3 && draft.bankDetails.accountNumber && draft.bankDetails.accountNumber !== draft.bankDetails.confirmAccountNumber) {
      toast.error('Bank account numbers do not match.')
      return false
    }
    return true
  }

  const saveContinue = () => {
    if (saveMutation.isPending || uploading || !validateStep()) return
    const key = KEYS[step]
    const next = Array.from(new Set([...completed, key])) as SectionKey[]
    saveMutation.mutate(next, { onSuccess: () => setStep((current) => Math.min(current + 1, KEYS.length - 1)) })
  }

  const saveDraftOnly = () => saveMutation.mutate(completed)

  if (validationQuery.isLoading) return <GuestState title="Loading invitation..." icon={<Loader2 className="mx-auto h-8 w-8 animate-spin" />} />
  if (validationQuery.isError) return <GuestState title="Invitation unavailable" description={errorMessage(validationQuery.error)} onRetry={() => void validationQuery.refetch()} />
  const invitation = validationQuery.data
  if (!invitation) return <GuestState title="Invitation unavailable" />
  const trackedStatus = success?.status || invitation.applicationStatus
  if (trackedStatus && ['SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED'].includes(trackedStatus)) {
    const statusDetails: Record<string, { title: string; message: string; icon: ReactNode }> = {
      SUBMITTED: { title: 'Application submitted', message: 'Your application is now waiting for salon owner approval.', icon: <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" /> },
      PENDING_APPROVAL: { title: 'Pending owner approval', message: 'Your application has been submitted. The salon owner will review your details.', icon: <Loader2 className="mx-auto h-14 w-14 text-amber-500" /> },
      APPROVED: { title: 'Application approved', message: 'Your staff account has been approved. You can now sign in to ZippSalon.', icon: <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" /> },
      REJECTED: { title: 'Application not approved', message: 'The salon owner has reviewed your application.', icon: <CheckCircle2 className="mx-auto h-14 w-14 text-muted-foreground" /> },
    }
    const details = statusDetails[trackedStatus] || statusDetails.PENDING_APPROVAL
    return <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4 py-10">
      <section className="w-full max-w-xl rounded-2xl border border-border bg-card p-7 text-center shadow-sm sm:p-10">
        {details.icon}
        <h1 className="mt-5 text-2xl font-bold sm:text-3xl">{details.title}</h1>
        <p className="mt-3 text-muted-foreground">{details.message}</p>
        <div className="mt-6 space-y-3 rounded-xl bg-muted/50 p-5 text-left">
          <Summary label="Salon" value={invitation.salon.name} />
          <Summary label="Applicant" value={success?.name || invitation.invitedStaff.name || 'Staff applicant'} />
          <Summary label="Submitted" value={success?.submittedAt ? new Date(success.submittedAt).toLocaleString() : invitation.submittedAt ? new Date(invitation.submittedAt).toLocaleString() : '—'} />
          <Summary label="Status" value={trackedStatus.replace(/_/g, ' ')} />
          {(trackedStatus === 'REJECTED' && invitation.rejectionReason) && <Summary label="Owner comments" value={invitation.rejectionReason} />}
          {(success?.applicationId || invitation.applicationId) && <Summary label="Application reference" value={success?.applicationId || invitation.applicationId || ''} />}
        </div>
        {trackedStatus === 'REJECTED' && invitation.rejectionReason && <p className="mt-4 whitespace-pre-wrap rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-left text-sm">{invitation.rejectionReason}</p>}
        {trackedStatus === 'APPROVED' && <a className="mt-6 inline-flex rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" href="/login">Continue to login</a>}
      </section>
    </main>
  }
  if (configQuery.isLoading) return <GuestState title="Loading onboarding form..." icon={<Loader2 className="mx-auto h-8 w-8 animate-spin" />} />
  if (configQuery.isError) return <GuestState title="Unable to load onboarding" description={errorMessage(configQuery.error)} onRetry={() => void configQuery.refetch()} />
  const config = configQuery.data
  if (!config) return <GuestState title="Invitation unavailable" />

  const completion = Math.round((completed.length / KEYS.length) * 100)
  const titles = ['Personal', 'Employment', 'Professional', 'Bank', 'Salary & Commission', 'Schedule', 'Documents', 'Access']

  return <main className="min-h-screen bg-muted/30">
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4 sm:px-6">
        <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-primary/10">{invitation.salon.logo ? <img src={invitation.salon.logo} alt={invitation.salon.name} className="h-full w-full object-cover" /> : <UserRound className="h-6 w-6" />}</div>
        <div><h1 className="font-bold">{invitation.salon.name}</h1><p className="text-sm text-muted-foreground">Staff onboarding · {completion}% complete</p></div>
      </div>
    </header>

    <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6">
      <nav className="grid grid-cols-4 gap-2 lg:grid-cols-8" aria-label="Onboarding sections">
        {titles.map((title, index) => <button key={title} type="button" onClick={() => setStep(index)} className={`rounded-lg border px-2 py-2 text-xs ${step === index ? 'border-primary bg-primary/10 text-primary' : completed.includes(KEYS[index]) ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border bg-card text-muted-foreground'}`}><span className="mr-1">{completed.includes(KEYS[index]) ? <Check className="inline h-3 w-3" /> : index + 1}</span>{title}</button>)}
      </nav>

      <section className="mt-5 rounded-2xl border border-border bg-card p-5 sm:p-7">
        <div className="mb-5 flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase text-primary">Step {step + 1} of 8</p><h2 className="mt-1 text-xl font-bold sm:text-2xl">{titles[step]}</h2></div><span className="text-sm text-muted-foreground">{completed.length}/{KEYS.length} complete</span></div>
        {invitation.applicationStatus === 'CHANGES_REQUESTED' && invitation.changesRequestedReason && <div role="status" className="mb-5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4"><p className="font-semibold">The salon owner requested changes</p><p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">{invitation.changesRequestedReason}</p><p className="mt-2 text-xs text-muted-foreground">Update the requested information and submit your application again.</p></div>}
        {step === 0 && <PersonalSection draft={draft} update={(patch) => update('personal', patch)} />}
        {step === 1 && <EmploymentSection draft={draft} config={config} update={(patch) => update('employment', patch)} />}
        {step === 2 && <ProfessionalSection draft={draft} config={config} setArrayValue={setArrayValue} update={(patch) => update('professional', patch)} />}
        {step === 3 && <BankSection draft={draft} config={config} update={(patch) => update('bankDetails', patch)} />}
        {step === 4 && <SalarySection draft={draft} config={config} update={(section, patch) => update(section, patch)} />}
        {step === 5 && <ScheduleSection draft={draft} update={(patch) => update('schedule', patch)} />}
        {step === 6 && <DocumentsSection draft={draft} config={config} documentType={documentType} setDocumentType={setDocumentType} previews={documentPreviews} uploading={uploading} progress={documentProgress} onUpload={uploadDocument} remove={(id) => {
          setDraft((current) => ({ ...current, documents: current.documents.filter((item) => item.id !== id) }))
          const preview = documentPreviews[id]
          if (preview) {
            URL.revokeObjectURL(preview.url)
            documentPreviewUrls.current.delete(preview.url)
            setDocumentPreviews((current) => {
              const next = { ...current }
              delete next[id]
              return next
            })
          }
        }} />}
        {step === 7 && <AccessSection draft={draft} update={(patch) => update('access', patch)} />}

        {step === 7 && <ReviewSection draft={draft} completed={completed} goTo={setStep} />}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <Button variant="outline" disabled={step === 0 || saveMutation.isPending || uploading} onClick={() => setStep((current) => Math.max(0, current - 1))}><ChevronLeft className="mr-2 h-4 w-4" />Previous</Button>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={saveMutation.isPending || submitMutation.isPending || uploading} onClick={saveDraftOnly}>{saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save as Draft</Button>
            {step < 7 ? <Button disabled={saveMutation.isPending || submitMutation.isPending || uploading} onClick={saveContinue}>{saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save &amp; Continue<ChevronRight className="ml-2 h-4 w-4" /></Button> : <Button disabled={submitMutation.isPending || saveMutation.isPending || uploading} onClick={() => { if (!submitMutation.isPending && validateSubmission()) submitMutation.mutate() }}>{submitMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Submit Application</Button>}
          </div>
        </div>
      </section>
    </div>
  </main>
}

function Field({ label, value, onChange, type = 'text', required = false }: { label: string; value: unknown; onChange: (value: string) => void; type?: string; required?: boolean }) {
  const id = `onboarding-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
  return <div className="space-y-2"><Label htmlFor={id}>{label}{required && <span className="text-destructive"> *</span>}</Label><Input id={id} type={type} value={String(value ?? '')} required={required} onChange={(event) => onChange(event.target.value)} /></div>
}
function SelectField({ label, value, onChange, options }: { label: string; value: unknown; onChange: (value: string) => void; options: string[] }) {
  return <div className="space-y-2"><Label>{label}</Label><select value={String(value ?? '')} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"><option value="">Select</option>{options.map((option) => <option key={option} value={option}>{option.replaceAll('_', ' ')}</option>)}</select></div>
}
function Grid({ children }: { children: ReactNode }) { return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div> }
function Summary({ label, value }: { label: string; value: string }) { return <div><dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words font-semibold">{value}</dd></div> }
function GuestState({ title, description, icon, onRetry }: { title: string; description?: string; icon?: ReactNode; onRetry?: () => void }) { return <main className="flex min-h-screen items-center justify-center bg-muted/30 px-4"><section className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center">{icon}<h1 className="mt-3 text-2xl font-bold">{title}</h1>{description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}{onRetry && <Button className="mt-5" variant="outline" onClick={onRetry}>Try again</Button>}</section></main> }

function PersonalSection({ draft, update }: { draft: Draft; update: (patch: Record<string, unknown>) => void }) {
  const p = draft.personal
  return <Grid>
    <Field label="First Name" required value={p.firstName} onChange={(firstName) => update({ firstName })} />
    <Field label="Last Name" value={p.lastName} onChange={(lastName) => update({ lastName })} />
    <SelectField label="Gender" value={p.gender} onChange={(gender) => update({ gender })} options={['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY']} />
    <Field label="Date of Birth" type="date" value={p.dateOfBirth} onChange={(dateOfBirth) => update({ dateOfBirth })} />
    <Field label="Mobile Number" required type="tel" value={p.phone} onChange={(phone) => update({ phone })} />
    <Field label="Email Address" type="email" value={p.email} onChange={(email) => update({ email })} />
    <Field label="WhatsApp Number" type="tel" value={p.whatsappNumber} onChange={(whatsappNumber) => update({ whatsappNumber })} />
    <Field label="Alternate Mobile" type="tel" value={p.alternateMobileNumber} onChange={(alternateMobileNumber) => update({ alternateMobileNumber })} />
    <Field label="Country" value={p.country} onChange={(country) => update({ country })} />
    <Field label="State" value={p.state} onChange={(state) => update({ state })} />
    <Field label="City" value={p.city} onChange={(city) => update({ city })} />
    <Field label="PIN Code" value={p.pincode} onChange={(pincode) => update({ pincode })} />
    <Field label="Emergency Contact Name" value={p.emergencyContactName} onChange={(emergencyContactName) => update({ emergencyContactName })} />
    <Field label="Emergency Contact Number" type="tel" value={p.emergencyContactNumber} onChange={(emergencyContactNumber) => update({ emergencyContactNumber })} />
    <Field label="Emergency Relationship" value={p.emergencyRelationship} onChange={(emergencyRelationship) => update({ emergencyRelationship })} />
    <div className="space-y-2 sm:col-span-2 lg:col-span-3"><Label>Address</Label><Textarea value={String(p.address ?? '')} onChange={(event) => update({ address: event.target.value })} /></div>
  </Grid>
}
function EmploymentSection({ draft, config, update }: { draft: Draft; config: GuestOnboardingConfig; update: (patch: Record<string, unknown>) => void }) {
  const e = draft.employment
  return <Grid>
    <Field label="Designation" value={e.designation} onChange={(designation) => update({ designation })} />
    <Field label="Job Role" value={e.jobRole} onChange={(jobRole) => update({ jobRole })} />
    <Field label="Department" value={e.department} onChange={(department) => update({ department })} />
    <SelectField label="Employment Type" value={e.employmentType} onChange={(employmentType) => update({ employmentType })} options={config.options.employmentTypes} />
    <Field label="Joining Date" required type="date" value={e.joiningDate} onChange={(joiningDate) => update({ joiningDate })} />
    <SelectField label="Employment Status" value={e.employmentStatus} onChange={(employmentStatus) => update({ employmentStatus })} options={config.options.employmentStatuses} />
    <Field label="Experience in Years" type="number" value={e.experienceYears} onChange={(experienceYears) => update({ experienceYears: experienceYears ? Number(experienceYears) : undefined })} />
    <Field label="Previous Company" value={e.previousCompany} onChange={(previousCompany) => update({ previousCompany })} />
    <Field label="Previous Designation" value={e.previousDesignation} onChange={(previousDesignation) => update({ previousDesignation })} />
    <div className="space-y-2 sm:col-span-2 lg:col-span-3"><Label>Description</Label><Textarea value={String(e.description ?? '')} onChange={(event) => update({ description: event.target.value })} /></div>
  </Grid>
}
function ProfessionalSection({ draft, config, setArrayValue, update }: { draft: Draft; config: GuestOnboardingConfig; setArrayValue: (section: 'professional', key: 'skills' | 'serviceIds' | 'serviceCategoryIds' | 'certifications' | 'languagesKnown', value: string) => void; update: (patch: Record<string, unknown>) => void }) {
  const p = draft.professional
  return <div className="space-y-5">
    <Grid>
      <Field label="Specialization" value={p.specialization} onChange={(specialization) => update({ specialization })} />
      <Field label="Professional Qualification" value={p.professionalQualification} onChange={(professionalQualification) => update({ professionalQualification })} />
    </Grid>
    <ChipInput label="Skills" value={String(p.skillsText ?? '')} onAdd={(value) => setArrayValue('professional', 'skills', value)} values={(p.skills as string[]) || []} onRemove={(value) => setArrayValue('professional', 'skills', value)} />
    <ChipInput label="Certifications" value={String(p.certificationsText ?? '')} onAdd={(value) => setArrayValue('professional', 'certifications', value)} values={(p.certifications as string[]) || []} onRemove={(value) => setArrayValue('professional', 'certifications', value)} />
    <ChipInput label="Languages Known" value={String(p.languagesText ?? '')} onAdd={(value) => setArrayValue('professional', 'languagesKnown', value)} values={(p.languagesKnown as string[]) || []} onRemove={(value) => setArrayValue('professional', 'languagesKnown', value)} />
    <OptionChecks label="Service Categories" options={config.options.categories} values={(p.serviceCategoryIds as string[]) || []} onToggle={(value) => setArrayValue('professional', 'serviceCategoryIds', value)} />
    <OptionChecks label="Assigned Services" options={config.options.services} values={(p.serviceIds as string[]) || []} onToggle={(value) => setArrayValue('professional', 'serviceIds', value)} />
    <div className="space-y-2"><Label>Bio</Label><Textarea value={String(p.bio ?? '')} onChange={(event) => update({ bio: event.target.value })} /></div>
  </div>
}
function ChipInput({ label, onAdd, values, onRemove }: { label: string; value: string; onAdd: (value: string) => void; values: string[]; onRemove: (value: string) => void }) {
  const [entry, setEntry] = useState('')
  return <div className="space-y-2"><Label>{label}</Label><div className="flex gap-2"><Input value={entry} onChange={(event) => setEntry(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); setEntry(''); onAdd(entry.trim()) } }} /><Button type="button" variant="outline" onClick={() => { if (entry.trim()) onAdd(entry.trim()); setEntry('') }}>Add</Button></div><div className="flex flex-wrap gap-2">{values.map((item) => <button key={item} type="button" onClick={() => onRemove(item)} className="rounded-full bg-muted px-3 py-1 text-sm">{item} ×</button>)}</div></div>
}
function OptionChecks({ label, options, values, onToggle }: { label: string; options: Array<{ id: string; name: string }>; values: string[]; onToggle: (value: string) => void }) {
  return <div className="space-y-2"><Label>{label}</Label><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{options.map((option) => <label key={option.id} className="flex items-center gap-2 rounded-lg border border-border p-3 text-sm"><input type="checkbox" checked={values.includes(option.id)} onChange={() => onToggle(option.id)} />{option.name}</label>)}</div></div>
}
function BankSection({ draft, config, update }: { draft: Draft; config: GuestOnboardingConfig; update: (patch: Record<string, unknown>) => void }) {
  const b = draft.bankDetails
  return <Grid>
    <Field label="Account Holder Name" value={b.accountHolderName} onChange={(accountHolderName) => update({ accountHolderName })} />
    <Field label="Bank Name" value={b.bankName} onChange={(bankName) => update({ bankName })} />
    <Field label="Account Number" type="password" value={b.accountNumber} onChange={(accountNumber) => update({ accountNumber })} />
    <Field label="Confirm Account Number" type="password" value={b.confirmAccountNumber} onChange={(confirmAccountNumber) => update({ confirmAccountNumber })} />
    <Field label="IFSC Code" value={b.ifscCode} onChange={(ifscCode) => update({ ifscCode: String(ifscCode).toUpperCase() })} />
    <SelectField label="Account Type" value={b.accountType} onChange={(accountType) => update({ accountType })} options={config.options.accountTypes} />
    <Field label="Branch Name" value={b.branchName} onChange={(branchName) => update({ branchName })} />
    <Field label="UPI ID" value={b.upiId} onChange={(upiId) => update({ upiId })} />
    <Field label="UPI Name" value={b.upiName} onChange={(upiName) => update({ upiName })} />
  </Grid>
}
function SalarySection({ draft, config, update }: { draft: Draft; config: GuestOnboardingConfig; update: (section: 'salary' | 'commission', patch: Record<string, unknown>) => void }) {
  const s = draft.salary
  const c = draft.commission
  return <div className="space-y-6">
    <Grid>
      <SelectField label="Salary Type" value={s.salaryType} onChange={(salaryType) => update('salary', { salaryType })} options={config.options.salaryTypes} />
      <Field label="Basic Salary" type="number" value={s.basicSalary} onChange={(basicSalary) => update('salary', { basicSalary: basicSalary ? Number(basicSalary) : undefined })} />
      <Field label="Allowances" type="number" value={s.allowances} onChange={(allowances) => update('salary', { allowances: allowances ? Number(allowances) : undefined })} />
      <Field label="Incentives" type="number" value={s.incentives} onChange={(incentives) => update('salary', { incentives: incentives ? Number(incentives) : undefined })} />
      <SelectField label="Payment Frequency" value={s.paymentFrequency} onChange={(paymentFrequency) => update('salary', { paymentFrequency })} options={config.options.paymentFrequencies} />
      <SelectField label="Payment Method" value={s.paymentMethod} onChange={(paymentMethod) => update('salary', { paymentMethod })} options={config.options.paymentMethods} />
      <Field label="Effective Date" type="date" value={s.effectiveDate} onChange={(effectiveDate) => update('salary', { effectiveDate })} />
      <div className="space-y-2 sm:col-span-2"><Label>Notes</Label><Textarea value={String(s.notes ?? '')} onChange={(event) => update('salary', { notes: event.target.value })} /></div>
    </Grid>
    <div className="flex items-center justify-between rounded-lg border border-border p-4"><div><p className="font-medium">Enable Commission</p><p className="text-sm text-muted-foreground">Commission changes require administrator approval.</p></div><Switch checked={Boolean(c.enabled)} onCheckedChange={(enabled) => update('commission', { enabled })} /></div>
    {Boolean(c.enabled) && <Grid>
      <SelectField label="Commission Type" value={c.commissionType} onChange={(commissionType) => update('commission', { commissionType })} options={config.options.commissionTypes} />
      <Field label="Default Commission %" type="number" value={c.defaultCommissionPercent} onChange={(defaultCommissionPercent) => update('commission', { defaultCommissionPercent: defaultCommissionPercent ? Number(defaultCommissionPercent) : undefined })} />
      <Field label="Default Fixed Commission" type="number" value={c.defaultFixedCommission} onChange={(defaultFixedCommission) => update('commission', { defaultFixedCommission: defaultFixedCommission ? Number(defaultFixedCommission) : undefined })} />
      <Field label="Commission Effective Date" required type="date" value={c.effectiveDate} onChange={(effectiveDate) => update('commission', { effectiveDate })} />
    </Grid>}
  </div>
}
function ScheduleSection({ draft, update }: { draft: Draft; update: (patch: Record<string, unknown>) => void }) {
  const s = draft.schedule
  const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY']
  const working = (s.workingDays as string[]) || []
  const off = (s.weeklyOffDays as string[]) || []
  const toggle = (key: 'workingDays' | 'weeklyOffDays', value: string) => {
    const values = (s[key] as string[]) || []
    update({ [key]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] })
  }
  return <div className="space-y-5">
    <div><Label>Working Days</Label><div className="mt-2 flex flex-wrap gap-2">{DAYS.map((day) => <button key={day} type="button" onClick={() => toggle('workingDays', day)} className={`rounded-lg border px-3 py-2 text-sm ${working.includes(day) ? 'border-primary bg-primary/10' : 'border-border'}`}>{day}</button>)}</div></div>
    <div><Label>Weekly Off Days</Label><div className="mt-2 flex flex-wrap gap-2">{DAYS.map((day) => <button key={day} type="button" onClick={() => toggle('weeklyOffDays', day)} className={`rounded-lg border px-3 py-2 text-sm ${off.includes(day) ? 'border-primary bg-primary/10' : 'border-border'}`}>{day}</button>)}</div></div>
    <Grid>
      <Field label="Shift Start Time" type="time" value={s.shiftStartTime} onChange={(shiftStartTime) => update({ shiftStartTime })} />
      <Field label="Shift End Time" type="time" value={s.shiftEndTime} onChange={(shiftEndTime) => update({ shiftEndTime })} />
      <Field label="Break Start Time" type="time" value={s.breakStartTime} onChange={(breakStartTime) => update({ breakStartTime })} />
      <Field label="Break End Time" type="time" value={s.breakEndTime} onChange={(breakEndTime) => update({ breakEndTime })} />
      <Field label="Maximum Daily Bookings" type="number" value={s.maximumDailyBookings} onChange={(maximumDailyBookings) => update({ maximumDailyBookings: maximumDailyBookings ? Number(maximumDailyBookings) : null })} />
    </Grid>
    <div className="grid gap-3 sm:grid-cols-3"><SwitchRow label="Leave Eligibility" checked={Boolean(s.leaveEligibility)} onChange={(leaveEligibility) => update({ leaveEligibility })} /><SwitchRow label="Appointment Availability" checked={Boolean(s.appointmentAvailability)} onChange={(appointmentAvailability) => update({ appointmentAvailability })} /><SwitchRow label="Schedule Active" checked={Boolean(s.isActive)} onChange={(isActive) => update({ isActive })} /></div>
  </div>
}
function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) { return <div className="flex items-center justify-between rounded-lg border border-border p-3"><Label>{label}</Label><Switch checked={checked} onCheckedChange={onChange} /></div> }
function DocumentsSection({ draft, config, documentType, setDocumentType, previews, uploading, progress, onUpload, remove }: { draft: Draft; config: GuestOnboardingConfig; documentType: string; setDocumentType: (type: string) => void; previews: Record<string, { url: string; mimeType: string; fileName: string }>; uploading: boolean; progress: Record<string, number>; onUpload: (event: ChangeEvent<HTMLInputElement>) => void; remove: (id: string) => void }) {
  return <div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label htmlFor="onboarding-document-type">Document type</Label><select id="onboarding-document-type" value={documentType} onChange={(event) => setDocumentType(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{config.options.documentTypes.map((type: string) => <option key={type} value={type}>{type.replaceAll('_', ' ')}</option>)}</select></div><div className="space-y-2"><Label htmlFor="onboarding-document-upload">Upload documents</Label><Input id="onboarding-document-upload" type="file" accept=".pdf,.jpg,.jpeg,.png" multiple onChange={onUpload} disabled={uploading} /><p className="text-xs text-muted-foreground">PDF, JPEG or PNG, up to 10 MB each.</p></div></div>{Object.entries(progress).map(([name, value]) => <div key={name} className="text-sm"><div className="flex justify-between"><span>{name}</span><span>{value}%</span></div><div className="mt-1 h-2 rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${value}%` }} /></div></div>)}<div className="space-y-2">{draft.documents.map((document) => { const preview = previews[document.id]; return <div key={document.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm"><div className="flex min-w-0 items-center gap-3">{preview?.mimeType.startsWith('image/') ? <img src={preview.url} alt={preview.fileName} className="h-12 w-12 rounded object-cover" /> : <Upload className="h-4 w-4 shrink-0 text-emerald-600" />}<div className="min-w-0"><p className="font-medium">{preview?.fileName || document.fileName || document.documentType}</p><p className="text-xs text-muted-foreground">{document.documentType.replaceAll('_', ' ')}</p>{preview && <a className="text-xs text-primary underline" href={preview.url} target="_blank" rel="noreferrer">Preview</a>}</div></div><Button type="button" size="icon" variant="ghost" aria-label="Remove document" onClick={() => remove(document.id)}><Trash2 className="h-4 w-4" /></Button></div> })}</div>{draft.documents.length === 0 && <p className="text-sm text-muted-foreground">No documents uploaded yet.</p>}<p className="text-xs text-muted-foreground">Available types: {config.options.documentTypes.join(', ')}</p></div>
}
function AccessSection({ draft, update }: { draft: Draft; update: (patch: Record<string, unknown>) => void }) {
  return <div className="space-y-5"><div className="rounded-lg border border-border bg-muted/40 p-4"><p className="font-medium">Your salon administrator will configure your account access and permissions after reviewing your onboarding details.</p><p className="mt-2 text-sm text-muted-foreground">You cannot select your own role or module permissions.</p></div><SwitchRow label="Staff Account Access Required" checked={Boolean(draft.access.requestAccountAccess)} onChange={(requestAccountAccess) => update({ requestAccountAccess })} /><div className="grid gap-4 sm:grid-cols-2"><Field label="Login Email" value={draft.personal.email} onChange={() => undefined} /><Field label="Mobile Number" value={draft.personal.phone} onChange={() => undefined} /></div></div>
}
function ReviewSection({ draft, completed, goTo }: { draft: Draft; completed: SectionKey[]; goTo: (step: number) => void }) {
  const labels = ['Personal', 'Employment', 'Professional', 'Bank', 'Salary & Commission', 'Schedule', 'Documents', 'Access']
  return <div className="mb-6 grid gap-2 sm:grid-cols-2">{labels.map((label, index) => { const key = KEYS[index]; const done = completed.includes(key) || (key === 'personal' && draft.personal.firstName && draft.personal.phone) || (key === 'employment' && draft.employment.joiningDate); return <button key={label} type="button" onClick={() => goTo(index)} className="flex items-center justify-between rounded-lg border border-border p-3 text-left"><span>{label}</span><span className={done ? 'text-emerald-600' : 'text-amber-600'}>{done ? 'Complete' : 'Incomplete'}</span></button> })}</div>
}
