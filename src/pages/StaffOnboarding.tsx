import { useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { ArrowLeft, ArrowRight, Check, Loader2, Plus, Trash2, Upload, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { usePermissionContext } from '@/components/PermissionGuard'
import { useAuthStore } from '@/store/useAuthStore'
import { adminService } from '@/services/admin.service'
import { rbacService, type StaffRole } from '@/services/rbac.service'
import { salonService, type Category, type Service } from '@/services/service.service'
import { staffService, type Staff, type StaffBankDetails, type StaffDocumentType, type StaffProfileInput, type StaffSalaryInput, type StaffCommissionInput, type StaffScheduleInput } from '@/services/staff.service'
import { userService } from '@/services/user.service'

const DAYS = [
  ['MONDAY', 'Monday'],
  ['TUESDAY', 'Tuesday'],
  ['WEDNESDAY', 'Wednesday'],
  ['THURSDAY', 'Thursday'],
  ['FRIDAY', 'Friday'],
  ['SATURDAY', 'Saturday'],
  ['SUNDAY', 'Sunday'],
] as const

const DOCUMENT_TYPES: Array<{ value: StaffDocumentType; label: string }> = [
  { value: 'AADHAAR', label: 'Aadhaar Card' },
  { value: 'PAN', label: 'PAN Card' },
  { value: 'ADDRESS_PROOF', label: 'Address Proof' },
  { value: 'PROFESSIONAL_CERTIFICATE', label: 'Professional Certificate' },
  { value: 'EXPERIENCE_LETTER', label: 'Experience Letter' },
  { value: 'EMPLOYMENT_AGREEMENT', label: 'Employment Agreement' },
  { value: 'BANK_PROOF', label: 'Bank Proof' },
  { value: 'OTHER', label: 'Other Document' },
]

const STEPS = ['Personal', 'Employment', 'Professional', 'Bank', 'Salary & Commission', 'Schedule', 'Documents', 'Access']
const today = () => new Date().toISOString().slice(0, 10)

type OnboardingForm = {
  personal: {
    firstName: string
    lastName: string
    gender: string
    dob: string
    phone: string
    whatsappNumber: string
    email: string
    alternateMobileNumber: string
    address: string
    country: string
    state: string
    city: string
    pincode: string
    emergencyContactName: string
    emergencyContactNumber: string
    emergencyRelationship: string
    profilePhotoUrl: string
  }
  employment: {
    designation: string
    department: string
    employmentType: string
    joiningDate: string
    reportingManagerId: string
    employmentStatus: string
    previousCompany: string
    experienceYears: string
    description: string
    salonId: string
    branchId: string
  }
  professional: {
    specialization: string
    skills: string[]
    serviceIds: string[]
    serviceCategoryIds: string[]
    professionalQualification: string
    certifications: string[]
    languagesKnown: string[]
    bio: string
    portfolioImages: string
  }
  bank: {
    accountHolderName: string
    bankName: string
    accountNumber: string
    confirmAccountNumber: string
    ifscCode: string
    accountType: string
    branchName: string
    upiId: string
  }
  salary: {
    configured: boolean
    salaryType: StaffSalaryInput['salaryType']
    basicSalary: string
    allowances: string
    incentives: string
    paymentFrequency: string
    paymentMethod: string
    effectiveDate: string
  }
  commission: {
    enabled: boolean
    commissionType: StaffCommissionInput['commissionType']
    defaultCommissionPercent: string
    defaultFixedCommission: string
    effectiveDate: string
    rules: Array<{ targetId: string; targetType: 'service' | 'category'; rateType: 'PERCENTAGE' | 'FIXED'; rate: string }>
  }
  schedule: {
    workingDays: string[]
    shiftStartTime: string
    shiftEndTime: string
    breakStartTime: string
    breakEndTime: string
    leaveEligibility: boolean
    appointmentAvailability: boolean
    maximumDailyBookings: string
  }
  staffRoleId: string
}

type PendingDocument = {
  file: File
  documentType: StaffDocumentType
  documentNumber: string
  expiryDate: string
}

const emptyForm = (): OnboardingForm => ({
  personal: {
    firstName: '', lastName: '', gender: '', dob: '', phone: '', whatsappNumber: '', email: '',
    alternateMobileNumber: '', address: '', country: '', state: '', city: '', pincode: '',
    emergencyContactName: '', emergencyContactNumber: '', emergencyRelationship: '', profilePhotoUrl: '',
  },
  employment: {
    designation: '', department: '', employmentType: 'FULL_TIME', joiningDate: today(), reportingManagerId: '',
    employmentStatus: 'ACTIVE', previousCompany: '', experienceYears: '', description: '', salonId: '', branchId: '',
  },
  professional: {
    specialization: '', skills: [], serviceIds: [], serviceCategoryIds: [], professionalQualification: '',
    certifications: [], languagesKnown: [], bio: '', portfolioImages: '',
  },
  bank: {
    accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '',
    accountType: '', branchName: '', upiId: '',
  },
  salary: {
    configured: false, salaryType: 'FIXED', basicSalary: '', allowances: '', incentives: '',
    paymentFrequency: 'MONTHLY', paymentMethod: 'BANK_TRANSFER', effectiveDate: today(),
  },
  commission: {
    enabled: false, commissionType: 'PERCENTAGE', defaultCommissionPercent: '', defaultFixedCommission: '',
    effectiveDate: today(), rules: [],
  },
  schedule: {
    workingDays: [], shiftStartTime: '', shiftEndTime: '', breakStartTime: '', breakEndTime: '',
    leaveEligibility: true, appointmentAvailability: true, maximumDailyBookings: '',
  },
  staffRoleId: '',
})

const clean = (value: string) => value.trim() || undefined
const numeric = (value: string) => value.trim() ? Number(value) : undefined
const errorMessage = (error: unknown) => {
  const response = (error as { response?: { data?: { message?: string } } })?.response
  return response?.data?.message || (error as { message?: string })?.message || 'Please try again.'
}
const bankInputFrom = (bank?: StaffBankDetails | null) => ({
  accountHolderName: bank?.accountHolderName || '',
  bankName: bank?.bankName || '',
  accountNumber: '',
  confirmAccountNumber: '',
  ifscCode: bank?.ifscCode || '',
  accountType: bank?.accountType || '',
  branchName: bank?.branchName || '',
  upiId: bank?.upiId || '',
})

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required = false,
  placeholder,
  disabled = false,
}: {
  label: string
  value: string
  onChange?: (value: string) => void
  type?: string
  required?: boolean
  placeholder?: string
  disabled?: boolean
}) {
  return <div className="space-y-2">
    <Label>{label}{required && <span className="text-destructive"> *</span>}</Label>
    <Input type={type} value={value} required={required} placeholder={placeholder} disabled={disabled} onChange={(event) => onChange?.(event.target.value)} />
  </div>
}

function SelectField({
  label,
  value,
  onChange,
  options,
  placeholder = 'Select an option',
  required = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  placeholder?: string
  required?: boolean
}) {
  return <div className="space-y-2">
    <Label>{label}{required && <span className="text-destructive"> *</span>}</Label>
    <select value={value} onChange={(event) => onChange(event.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
      <option value="">{placeholder}</option>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </div>
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-6">
    <div><h2 className="text-lg font-semibold">{title}</h2>{description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}</div>
    {children}
  </section>
}

function ChipEditor({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (values: string[]) => void; placeholder: string }) {
  const [entry, setEntry] = useState('')
  const add = () => {
    const value = entry.trim()
    if (value && !values.includes(value)) onChange([...values, value])
    setEntry('')
  }
  return <div className="space-y-2">
    <Label>{label}</Label>
    <div className="flex gap-2"><Input value={entry} placeholder={placeholder} onChange={(event) => setEntry(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ',') { event.preventDefault(); add() } }} /><Button type="button" variant="outline" onClick={add} aria-label={`Add ${label}`}><Plus className="h-4 w-4" /></Button></div>
    {values.length > 0 && <div className="flex flex-wrap gap-2">{values.map((value) => <span key={value} className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-sm">{value}<button type="button" className="text-muted-foreground hover:text-foreground" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((item) => item !== value))}>×</button></span>)}</div>}
  </div>
}

export default function StaffOnboarding() {
  const { id } = useParams()
  const editing = Boolean(id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { hasPermission, hasModuleAccess, isLoading: permissionsLoading, isError: permissionsError } = usePermissionContext()
  const hasBranchAccess = hasModuleAccess('branches')
  const isAdmin = Boolean(user?.roles.some((role) => ['ADMIN', 'SUPER_ADMIN'].includes(role)))
  const isVendor = Boolean(user?.roles.includes('VENDOR'))
  const canWriteBank = hasPermission('staff_bank_details.create') || hasPermission('staff_bank_details.update')
  const canViewBank = hasPermission('staff_bank_details.view')
  const canManageDocuments = hasPermission('staff.edit')
  const [form, setForm] = useState<OnboardingForm>(emptyForm)
  const [activeStep, setActiveStep] = useState(0)
  const [dirty, setDirty] = useState(false)
  const [loadedStaffId, setLoadedStaffId] = useState<string | null>(null)
  const [pendingDocuments, setPendingDocuments] = useState<PendingDocument[]>([])
  const [documentType, setDocumentType] = useState<StaffDocumentType>('AADHAAR')
  const [documentNumber, setDocumentNumber] = useState('')
  const [documentExpiry, setDocumentExpiry] = useState('')
  const [photoUploading, setPhotoUploading] = useState(false)
  const [portfolioUploading, setPortfolioUploading] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [existingBank, setExistingBank] = useState<StaffBankDetails | null>(null)

  const detailQuery = useQuery({
    queryKey: ['staff-detail', id],
    queryFn: () => staffService.getStaffById(id!),
    enabled: editing,
    retry: false,
  })
  const rootSalonId = form.employment.salonId || detailQuery.data?.mainSalonId || detailQuery.data?.salon?.parentId || detailQuery.data?.salonId || ''

  const salonsQuery = useQuery({
    queryKey: ['staff-onboarding-salons', user?.id, isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) return (await adminService.getAllSalons({ limit: 100, filter: 'only_head_offices' })).salons || []
      if (isVendor) return (await userService.getAllMySalons()).filter((salon: { parentId?: string | null }) => !salon.parentId)
      return []
    },
    enabled: isAdmin || isVendor,
    retry: false,
  })
  const branchQuery = useQuery({
    queryKey: ['staff-onboarding-branches', rootSalonId, isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) return (await adminService.getAllSalons({ limit: 100, filter: 'only_branches', parentId: rootSalonId })).salons || []
      if (isVendor) return (await userService.getAllMySalons()).filter((salon: { parentId?: string | null }) => salon.parentId === rootSalonId)
      return []
    },
    enabled: hasBranchAccess && Boolean(rootSalonId) && (isAdmin || isVendor),
    retry: false,
  })
  const rolesQuery = useQuery({
    queryKey: ['staff-onboarding-roles', rootSalonId],
    queryFn: () => rbacService.getStaffRoles(rootSalonId || undefined),
    enabled: Boolean(rootSalonId),
    retry: false,
  })
  const servicesQuery = useQuery({
    queryKey: ['staff-onboarding-services', rootSalonId],
    queryFn: () => salonService.getSalonServices(rootSalonId, { limit: 100 }),
    enabled: Boolean(rootSalonId),
    retry: false,
  })
  const categoriesQuery = useQuery({
    queryKey: ['staff-onboarding-categories'],
    queryFn: () => salonService.getCategories(),
    retry: false,
  })
  const managersQuery = useQuery({
    queryKey: ['staff-onboarding-managers', rootSalonId],
    queryFn: () => staffService.getStaffPage(rootSalonId, { page: 1, limit: 100, status: 'ACTIVE' }),
    enabled: Boolean(rootSalonId),
    retry: false,
  })
  const bankQuery = useQuery({
    queryKey: ['staff-bank-details', id],
    queryFn: () => staffService.getBankDetails(id!),
    enabled: Boolean(id && canViewBank),
    retry: false,
  })
  const salaryQuery = useQuery({
    queryKey: ['staff-salary', id],
    queryFn: () => staffService.getSalary(id!),
    enabled: Boolean(id && hasPermission('staff.edit')),
    retry: false,
  })
  const commissionQuery = useQuery({
    queryKey: ['staff-commission', id],
    queryFn: () => staffService.getCommission(id!),
    enabled: Boolean(id && hasPermission('staff.edit')),
    retry: false,
  })
  const scheduleQuery = useQuery({
    queryKey: ['staff-schedule', id],
    queryFn: () => staffService.getSchedule(id!),
    enabled: Boolean(id && hasPermission('staff.edit')),
    retry: false,
  })
  const documentsQuery = useQuery({
    queryKey: ['staff-documents', id],
    queryFn: () => staffService.getDocuments(id!),
    enabled: Boolean(id && canManageDocuments),
    retry: false,
  })

  const branchOptions = branchQuery.data || []
  const services = servicesQuery.data?.data || []
  const categories = categoriesQuery.data || []
  const staffRoles = rolesQuery.data || []
  const selectedRole = staffRoles.find((role) => role.id === form.staffRoleId)
  const bankHasExisting = Boolean(bankQuery.data?.hasBankDetails || existingBank?.hasBankDetails)

  useEffect(() => {
    if (!editing || !id || loadedStaffId === id || !detailQuery.data) return
    if ((canViewBank && bankQuery.isLoading) || (hasPermission('staff.edit') && (salaryQuery.isLoading || commissionQuery.isLoading || scheduleQuery.isLoading))) return
    const staff = detailQuery.data
    const profile = staff.staffProfile
    const salary = salaryQuery.data
    const commission = commissionQuery.data
    const schedule = scheduleQuery.data
    setForm({
      personal: {
        firstName: staff.user.firstName || '',
        lastName: staff.user.lastName || '',
        gender: '',
        dob: '',
        phone: `+${staff.user.countryCode || '91'}${staff.user.phone || ''}`,
        whatsappNumber: profile?.whatsappNumber || '',
        email: staff.user.email || '',
        alternateMobileNumber: profile?.alternateMobileNumber || '',
        address: profile?.address || '',
        country: profile?.country || '',
        state: profile?.state || '',
        city: profile?.city || '',
        pincode: profile?.pincode || '',
        emergencyContactName: profile?.emergencyContactName || '',
        emergencyContactNumber: profile?.emergencyContactNumber || '',
        emergencyRelationship: profile?.emergencyRelationship || '',
        profilePhotoUrl: profile?.profilePhotoUrl || staff.avatar || '',
      },
      employment: {
        designation: profile?.designation || staff.designation || '',
        department: profile?.department || '',
        employmentType: profile?.employmentType || 'FULL_TIME',
        joiningDate: profile?.joiningDate?.slice(0, 10) || today(),
        reportingManagerId: profile?.reportingManagerId || '',
        employmentStatus: profile?.employmentStatus || staff.employmentStatus || (staff.isActive ? 'ACTIVE' : 'INACTIVE'),
        previousCompany: profile?.previousCompany || '',
        experienceYears: String(profile?.experienceYears ?? ''),
        description: profile?.description || '',
        salonId: staff.mainSalonId || staff.salon?.parentId || staff.salonId || '',
        branchId: hasBranchAccess ? staff.branchId || '' : '',
      },
      professional: {
        specialization: profile?.specialization || '',
        skills: profile?.skills || [],
        serviceIds: profile?.serviceAssignments?.map((item) => item.serviceId) || [],
        serviceCategoryIds: profile?.serviceCategoryIds || [],
        professionalQualification: profile?.professionalQualification || '',
        certifications: profile?.certifications || [],
        languagesKnown: profile?.languagesKnown || [],
        bio: profile?.bio || '',
        portfolioImages: (profile?.portfolioImages || []).join('\n'),
      },
      bank: bankInputFrom(bankQuery.data),
      salary: {
        configured: Boolean(salary),
        salaryType: salary?.salaryType || 'FIXED',
        basicSalary: String(salary?.basicSalary ?? ''),
        allowances: String(salary?.allowances ?? ''),
        incentives: String(salary?.incentives ?? ''),
        paymentFrequency: salary?.paymentFrequency || 'MONTHLY',
        paymentMethod: salary?.paymentMethod || 'BANK_TRANSFER',
        effectiveDate: salary?.effectiveDate?.slice(0, 10) || today(),
      },
      commission: {
        enabled: commission?.enabled || false,
        commissionType: commission?.commissionType || 'PERCENTAGE',
        defaultCommissionPercent: String(commission?.defaultCommissionPercent ?? ''),
        defaultFixedCommission: String(commission?.defaultFixedCommission ?? ''),
        effectiveDate: commission?.effectiveDate?.slice(0, 10) || today(),
        rules: commission?.rules?.map((rule) => ({
          targetId: rule.serviceId || rule.categoryId || '',
          targetType: rule.serviceId ? 'service' : 'category',
          rateType: rule.rateType,
          rate: String(rule.rate),
        })) || [],
      },
      schedule: {
        workingDays: schedule?.workingDays || [],
        shiftStartTime: schedule?.shiftStartTime || '',
        shiftEndTime: schedule?.shiftEndTime || '',
        breakStartTime: schedule?.breakStartTime || '',
        breakEndTime: schedule?.breakEndTime || '',
        leaveEligibility: schedule?.leaveEligibility ?? true,
        appointmentAvailability: schedule?.appointmentAvailability ?? true,
        maximumDailyBookings: String(schedule?.maximumDailyBookings ?? ''),
      },
      staffRoleId: staff.staffRole?.id || '',
    })
    setExistingBank(bankQuery.data || null)
    setDirty(false)
    setLoadedStaffId(id)
  }, [editing, id, loadedStaffId, detailQuery.data, bankQuery.data, bankQuery.isLoading, canViewBank, salaryQuery.data, salaryQuery.isLoading, commissionQuery.data, commissionQuery.isLoading, scheduleQuery.data, scheduleQuery.isLoading, hasPermission, hasBranchAccess])

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const updateSection = <K extends keyof OnboardingForm>(section: K, patch: Partial<OnboardingForm[K]>) => {
    setForm((current) => ({ ...current, [section]: Object.assign({}, current[section], patch) }))
    setDirty(true)
    setErrors({})
  }
  const toggleValue = (section: 'professional', key: 'serviceIds' | 'serviceCategoryIds' | 'skills' | 'certifications' | 'languagesKnown', value: string) => {
    const values = form[section][key]
    updateSection(section, { [key]: values.includes(value) ? values.filter((item) => item !== value) : [...values, value] })
  }

  const validateStep = (step: number) => {
    const next: Record<string, string> = {}
    if (step === 0) {
      if (!form.personal.firstName.trim()) next.firstName = 'First name is required.'
      if (!form.personal.lastName.trim()) next.lastName = 'Last name is required for a complete staff profile.'
      if (!form.personal.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.personal.email)) next.email = 'Enter a valid email address.'
      if (!/^\+?[0-9\s()-]{7,20}$/.test(form.personal.phone.trim())) next.phone = 'Enter a valid mobile number.'
    }
    if (step === 1) {
      if (!form.employment.designation.trim()) next.designation = 'Designation is required.'
      if (!form.employment.joiningDate) next.joiningDate = 'Joining date is required.'
      if (!form.employment.salonId) next.salonId = 'Select a salon.'
    }
    if (step === 3 && canWriteBank) {
      const account = form.bank.accountNumber.replace(/\s/g, '')
      if (!form.bank.accountHolderName.trim()) next.accountHolderName = 'Account holder name is required.'
      if (!form.bank.bankName.trim()) next.bankName = 'Bank name is required.'
      if (!bankHasExisting && !/^[0-9]{8,20}$/.test(account)) next.accountNumber = 'Enter an account number containing 8 to 20 digits.'
      if (account && !/^[0-9]{8,20}$/.test(account)) next.accountNumber = 'Enter an account number containing 8 to 20 digits.'
      if (account && account !== form.bank.confirmAccountNumber.replace(/\s/g, '')) next.confirmAccountNumber = 'Account numbers do not match.'
      if (!form.bank.ifscCode.trim() || !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(form.bank.ifscCode.trim())) next.ifscCode = 'Enter a valid IFSC code.'
      if (!form.bank.accountType) next.accountType = 'Select an account type.'
    }
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const validateAll = () => {
    for (let index = 0; index < STEPS.length; index += 1) {
      if (!validateStep(index)) {
        setActiveStep(index)
        return false
      }
    }
    return true
  }

  const toPayload = () => {
    const phone = form.personal.phone.trim()
    const phoneParts = phone.match(/^\+(\d{1,3})\s*(.*)$/)
    const countryCode = phoneParts?.[1] || '91'
    const mobile = (phoneParts?.[2] || phone).replace(/\D/g, '')
    const days = form.schedule.workingDays
    const profile: StaffProfileInput = {
      personal: {
        profilePhotoUrl: clean(form.personal.profilePhotoUrl),
        whatsappNumber: clean(form.personal.whatsappNumber),
        alternateMobileNumber: clean(form.personal.alternateMobileNumber),
        address: clean(form.personal.address),
        country: clean(form.personal.country),
        state: clean(form.personal.state),
        city: clean(form.personal.city),
        pincode: clean(form.personal.pincode),
        emergencyContactName: clean(form.personal.emergencyContactName),
        emergencyContactNumber: clean(form.personal.emergencyContactNumber),
        emergencyRelationship: clean(form.personal.emergencyRelationship),
      },
      employment: {
        designation: clean(form.employment.designation),
        jobRole: clean(form.employment.designation),
        department: clean(form.employment.department),
        employmentType: form.employment.employmentType as StaffProfileInput['employment'] extends { employmentType?: infer T } ? T : never,
        joiningDate: form.employment.joiningDate,
        reportingManagerId: clean(form.employment.reportingManagerId),
        employmentStatus: form.employment.employmentStatus as StaffProfileInput['employment'] extends { employmentStatus?: infer T } ? T : never,
        experienceYears: numeric(form.employment.experienceYears),
        previousCompany: clean(form.employment.previousCompany),
        description: clean(form.employment.description),
      },
      professional: {
        specialization: clean(form.professional.specialization),
        skills: form.professional.skills,
        serviceIds: form.professional.serviceIds,
        serviceCategoryIds: form.professional.serviceCategoryIds,
        professionalQualification: clean(form.professional.professionalQualification),
        certifications: form.professional.certifications,
        languagesKnown: form.professional.languagesKnown,
        bio: clean(form.professional.bio),
        portfolioImages: form.professional.portfolioImages.split(/\r?\n/).map((url) => url.trim()).filter(Boolean),
      },
      commission: {
        enabled: form.commission.enabled,
        commissionType: form.commission.commissionType,
        defaultCommissionPercent: numeric(form.commission.defaultCommissionPercent),
        defaultFixedCommission: numeric(form.commission.defaultFixedCommission),
        effectiveDate: form.commission.effectiveDate,
        isActive: form.commission.enabled,
        rules: form.commission.rules.filter((rule) => rule.targetId && rule.rate !== '').map((rule) => ({
          ...(rule.targetType === 'service' ? { serviceId: rule.targetId } : { categoryId: rule.targetId }),
          rateType: rule.rateType,
          rate: Number(rule.rate),
        })),
      },
    }
    const schedule: StaffScheduleInput = {
      workingDays: days,
      weeklyOffDays: DAYS.map(([value]) => value).filter((value) => !days.includes(value)),
      shiftStartTime: clean(form.schedule.shiftStartTime),
      shiftEndTime: clean(form.schedule.shiftEndTime),
      breakStartTime: clean(form.schedule.breakStartTime),
      breakEndTime: clean(form.schedule.breakEndTime),
      leaveEligibility: form.schedule.leaveEligibility,
      appointmentAvailability: form.schedule.appointmentAvailability,
      maximumDailyBookings: numeric(form.schedule.maximumDailyBookings) ?? null,
    }
    if (form.schedule.shiftStartTime || form.schedule.shiftEndTime || days.length) profile.schedule = schedule
    if (form.salary.configured) {
      profile.salary = {
        salaryType: form.salary.salaryType,
        basicSalary: numeric(form.salary.basicSalary),
        allowances: numeric(form.salary.allowances),
        incentives: numeric(form.salary.incentives),
        paymentFrequency: form.salary.paymentFrequency as StaffSalaryInput['paymentFrequency'],
        paymentMethod: form.salary.paymentMethod as StaffSalaryInput['paymentMethod'],
        effectiveDate: form.salary.effectiveDate,
        status: 'ACTIVE',
      }
    }
    if (canWriteBank) {
      const accountNumber = form.bank.accountNumber.replace(/\s/g, '')
      profile.bankDetails = {
        accountHolderName: clean(form.bank.accountHolderName),
        bankName: clean(form.bank.bankName),
        ...(accountNumber ? { accountNumber } : {}),
        ifscCode: clean(form.bank.ifscCode)?.toUpperCase(),
        accountType: form.bank.accountType as StaffProfileInput['bankDetails'] extends { accountType?: infer T } ? T : never,
        branchName: clean(form.bank.branchName),
        upiId: clean(form.bank.upiId),
      }
    }
    return {
      salonId: form.employment.salonId,
      ...(hasBranchAccess && form.employment.branchId ? { branchId: form.employment.branchId } : {}),
      role: clean(form.employment.designation),
      ...(form.staffRoleId ? { staffRoleId: form.staffRoleId } : {}),
      isActive: ['ACTIVE', 'ON_LEAVE'].includes(form.employment.employmentStatus),
      user: {
        firstName: form.personal.firstName.trim(),
        lastName: form.personal.lastName.trim(),
        email: form.personal.email.trim(),
        phone: mobile,
        countryCode,
        ...(form.personal.gender ? { gender: form.personal.gender as 'MALE' | 'FEMALE' | 'OTHER' | 'PREFER_NOT_TO_SAY' } : {}),
        ...(form.personal.dob ? { dob: form.personal.dob } : {}),
      },
      profile,
    }
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!validateAll()) throw new Error('Review the required fields before saving.')
      const payload = toPayload()
      let saved: Staff
      if (editing && id) {
        const { bankDetails: _bankDetails, ...profileWithoutBank } = payload.profile
        saved = await staffService.updateStaff(id, { ...payload, profile: profileWithoutBank })
      } else {
        saved = await staffService.addStaff(payload)
      }
      const failures: string[] = []
      if (editing && id && canWriteBank) {
        try {
          const bankPayload = payload.profile.bankDetails
          if (bankPayload) await staffService.saveBankDetails(id, bankPayload, bankHasExisting)
        } catch (error) {
          failures.push(`Bank details: ${errorMessage(error)}`)
        }
      }
      for (const document of pendingDocuments) {
        try {
          await staffService.uploadDocument(saved.id, document.file, {
            documentType: document.documentType,
            ...(document.documentNumber ? { documentNumber: document.documentNumber } : {}),
            ...(document.expiryDate ? { expiryDate: document.expiryDate } : {}),
          })
        } catch (error) {
          failures.push(`${document.file.name}: ${errorMessage(error)}`)
        }
      }
      return { staff: saved, failures }
    },
    onSuccess: async ({ staff, failures }) => {
      setDirty(false)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['staff'] }),
        queryClient.invalidateQueries({ queryKey: ['staff-detail', staff.id] }),
        queryClient.invalidateQueries({ queryKey: ['staff-documents', staff.id] }),
        queryClient.invalidateQueries({ queryKey: ['staff-profile-completion', staff.id] }),
      ])
      if (failures.length) toast.error(`Staff saved, but some items need attention: ${failures.join(' ')}`)
      else toast.success(editing ? 'Staff profile updated.' : 'Staff member created.')
      navigate(`/staff/${staff.id}`)
    },
    onError: (error) => toast.error(errorMessage(error)),
  })

  const handleProfilePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/') || file.size > 10 * 1024 * 1024) {
      toast.error('Choose an image up to 10 MB.')
      return
    }
    setPhotoUploading(true)
    try {
      const url = await staffService.uploadProfileImage(file)
      updateSection('personal', { profilePhotoUrl: url })
    } catch (error) {
      toast.error(`Unable to upload profile photo. ${errorMessage(error)}`)
    } finally {
      setPhotoUploading(false)
    }
  }

  const handlePortfolioImages = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length) return
    const invalid = files.find((file) => !file.type.startsWith('image/') || file.size > 10 * 1024 * 1024)
    if (invalid) {
      toast.error('Portfolio images must be images up to 10 MB each.')
      return
    }
    setPortfolioUploading(true)
    const uploaded: string[] = []
    for (const file of files) {
      try {
        uploaded.push(await staffService.uploadProfileImage(file))
      } catch (error) {
        toast.error(`Unable to upload ${file.name}. ${errorMessage(error)}`)
      }
    }
    if (uploaded.length) {
      const current = form.professional.portfolioImages.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
      updateSection('professional', { portfolioImages: [...current, ...uploaded].join('\n') })
    }
    setPortfolioUploading(false)
  }

  const addPendingDocument = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    const valid = files.filter((file) => ['application/pdf', 'image/jpeg', 'image/png'].includes(file.type) && file.size <= 10 * 1024 * 1024)
    if (valid.length !== files.length) toast.error('Documents must be PDF, JPEG, or PNG files up to 10 MB.')
    setPendingDocuments((current) => [...current, ...valid.map((file) => ({
      file,
      documentType,
      documentNumber: documentNumber.trim(),
      expiryDate: documentExpiry,
    }))])
    setDirty(true)
  }

  const handleCancel = () => {
    if (dirty && !window.confirm('Discard your unsaved staff changes?')) return
    navigate('/staff')
  }

  const validateAndNext = () => {
    if (validateStep(activeStep)) setActiveStep((current) => Math.min(current + 1, STEPS.length - 1))
  }

  const daySet = useMemo(() => new Set(form.schedule.workingDays), [form.schedule.workingDays])
  const commissionPreview = form.commission.rules.reduce((sum, rule) => sum + (Number(rule.rate) || 0), 0)

  if (permissionsLoading) return <PageMessage>Loading permissions...</PageMessage>
  if (permissionsError) return <PageMessage error>Unable to verify your permissions. Refresh and try again.</PageMessage>
  if (editing && detailQuery.isLoading) return <PageMessage>Loading staff profile...</PageMessage>
  if (editing && detailQuery.isError) return <PageMessage error>Unable to load this staff profile. {errorMessage(detailQuery.error)}</PageMessage>
  if (editing && detailQuery.data && !loadedStaffId && ((canViewBank && bankQuery.isLoading) || (hasPermission('staff.edit') && (salaryQuery.isLoading || commissionQuery.isLoading || scheduleQuery.isLoading)))) return <PageMessage>Loading staff details...</PageMessage>

  return <main className="mx-auto max-w-6xl space-y-6 p-4 pb-24 sm:p-6 lg:p-8">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Button type="button" variant="ghost" size="icon" aria-label="Back to staff" onClick={handleCancel}><ArrowLeft className="h-5 w-5" /></Button>
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">{editing ? 'Edit Staff Profile' : 'Staff Onboarding'}</h1>
          <p className="mt-1 text-sm text-muted-foreground">Complete the profile in steps. Required fields are marked with an asterisk.</p>
        </div>
      </div>
      {editing && detailQuery.data?.employeeId && <span className="rounded-full bg-muted px-3 py-1.5 text-sm font-medium">Employee ID: {detailQuery.data.employeeId}</span>}
    </div>

    <nav aria-label="Staff onboarding steps" className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
      {STEPS.map((step, index) => <button key={step} type="button" onClick={() => setActiveStep(index)} className={`rounded-lg border px-3 py-2 text-left text-xs transition-colors sm:text-sm ${index === activeStep ? 'border-primary bg-primary/10 text-primary' : index < activeStep ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-border bg-card text-muted-foreground'}`}>
        <span className="mr-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-background text-[11px]">{index < activeStep ? <Check className="h-3 w-3" /> : index + 1}</span>{step}
      </button>)}
    </nav>

    {Object.keys(errors).length > 0 && <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Please correct the highlighted fields to continue.</div>}

    {activeStep === 0 && <Section title="Personal Information" description="Basic identity and contact information.">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-muted text-muted-foreground">
          {form.personal.profilePhotoUrl ? <img src={form.personal.profilePhotoUrl} alt="Staff profile" className="h-full w-full object-cover" /> : <UserRound className="h-10 w-10" />}
        </div>
        <div className="space-y-2"><Label htmlFor="staff-photo">Profile Photo</Label><Input id="staff-photo" type="file" accept="image/*" onChange={handleProfilePhoto} disabled={photoUploading} /><p className="text-xs text-muted-foreground">Images only, up to 10 MB. Select another image to replace the current photo.</p>{photoUploading && <span className="inline-flex items-center gap-2 text-sm"><Loader2 className="h-4 w-4 animate-spin" />Uploading photo...</span>}</div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="First Name" required value={form.personal.firstName} onChange={(value) => updateSection('personal', { firstName: value })} />
        <Field label="Last Name" required value={form.personal.lastName} onChange={(value) => updateSection('personal', { lastName: value })} />
        <SelectField label="Gender" value={form.personal.gender} onChange={(gender) => updateSection('personal', { gender })} options={[{ value: 'MALE', label: 'Male' }, { value: 'FEMALE', label: 'Female' }, { value: 'OTHER', label: 'Other' }, { value: 'PREFER_NOT_TO_SAY', label: 'Prefer not to say' }]} />
        <Field label="Date of Birth" type="date" value={form.personal.dob} onChange={(dob) => updateSection('personal', { dob })} />
        <Field label="Mobile Number" required type="tel" value={form.personal.phone} onChange={(phone) => updateSection('personal', { phone })} placeholder="+91 9876543210" />
        <Field label="WhatsApp Number" type="tel" value={form.personal.whatsappNumber} onChange={(whatsappNumber) => updateSection('personal', { whatsappNumber })} />
        <Field label="Email" required type="email" value={form.personal.email} onChange={(email) => updateSection('personal', { email })} />
        <Field label="Alternate Phone" type="tel" value={form.personal.alternateMobileNumber} onChange={(alternateMobileNumber) => updateSection('personal', { alternateMobileNumber })} />
        <Field label="Country" value={form.personal.country} onChange={(country) => updateSection('personal', { country })} />
        <Field label="State" value={form.personal.state} onChange={(state) => updateSection('personal', { state })} />
        <Field label="City" value={form.personal.city} onChange={(city) => updateSection('personal', { city })} />
        <Field label="Pincode" value={form.personal.pincode} onChange={(pincode) => updateSection('personal', { pincode })} />
      </div>
      <div className="space-y-2"><Label>Address</Label><Textarea value={form.personal.address} onChange={(event) => updateSection('personal', { address: event.target.value })} /></div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Emergency Contact Name" value={form.personal.emergencyContactName} onChange={(emergencyContactName) => updateSection('personal', { emergencyContactName })} />
        <Field label="Emergency Contact Number" type="tel" value={form.personal.emergencyContactNumber} onChange={(emergencyContactNumber) => updateSection('personal', { emergencyContactNumber })} />
        <Field label="Relationship" value={form.personal.emergencyRelationship} onChange={(emergencyRelationship) => updateSection('personal', { emergencyRelationship })} />
      </div>
      {errors.firstName && <InlineError>{errors.firstName}</InlineError>}{errors.lastName && <InlineError>{errors.lastName}</InlineError>}{errors.email && <InlineError>{errors.email}</InlineError>}{errors.phone && <InlineError>{errors.phone}</InlineError>}
    </Section>}

    {activeStep === 1 && <Section title="Employment Information" description="Employee ID is assigned by the backend when the profile is created.">
      {editing && detailQuery.data?.employeeId ? <div className="rounded-lg bg-muted p-3 text-sm">Employee ID: <strong>{detailQuery.data.employeeId}</strong></div> : <div className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Employee ID will be generated after saving.</div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Designation" required value={form.employment.designation} onChange={(designation) => updateSection('employment', { designation })} />
        <Field label="Department" value={form.employment.department} onChange={(department) => updateSection('employment', { department })} />
        <SelectField label="Employment Type" value={form.employment.employmentType} onChange={(employmentType) => updateSection('employment', { employmentType })} options={[{ value: 'FULL_TIME', label: 'Full time' }, { value: 'PART_TIME', label: 'Part time' }, { value: 'CONTRACT', label: 'Contract' }, { value: 'FREELANCER', label: 'Freelancer' }]} />
        <Field label="Joining Date" required type="date" value={form.employment.joiningDate} onChange={(joiningDate) => updateSection('employment', { joiningDate })} />
        <SelectField label="Reporting Manager" value={form.employment.reportingManagerId} onChange={(reportingManagerId) => updateSection('employment', { reportingManagerId })} options={(managersQuery.data?.items || []).filter((manager) => manager.id !== id).map((manager) => ({ value: manager.id, label: `${manager.user.firstName} ${manager.user.lastName || ''}`.trim() }))} />
        <SelectField label="Employment Status" value={form.employment.employmentStatus} onChange={(employmentStatus) => updateSection('employment', { employmentStatus })} options={[{ value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }, { value: 'ON_LEAVE', label: 'On leave' }, { value: 'SUSPENDED', label: 'Suspended' }]} />
        {(isAdmin || isVendor) && <SelectField label="Salon" required value={form.employment.salonId} onChange={(salonId) => updateSection('employment', { salonId, branchId: '' })} options={(salonsQuery.data || []).map((salon: { id: string; name: string }) => ({ value: salon.id, label: salon.name }))} />}
        {hasBranchAccess && (isAdmin || isVendor) && <SelectField label="Branch" value={form.employment.branchId} onChange={(branchId) => updateSection('employment', { branchId })} placeholder="Assign to salon / head office" options={branchOptions.map((branch: { id: string; name: string }) => ({ value: branch.id, label: branch.name }))} />}
        <Field label="Previous Company" value={form.employment.previousCompany} onChange={(previousCompany) => updateSection('employment', { previousCompany })} />
        <Field label="Previous Experience (years)" type="number" value={form.employment.experienceYears} onChange={(experienceYears) => updateSection('employment', { experienceYears })} />
      </div>
      <div className="space-y-2"><Label>Job Description</Label><Textarea maxLength={2000} value={form.employment.description} onChange={(event) => updateSection('employment', { description: event.target.value })} /></div>
      {(salonsQuery.isError || branchQuery.isError) && <InlineError>Unable to load salon or branch options. {errorMessage(salonsQuery.error || branchQuery.error)}</InlineError>}
      {errors.designation && <InlineError>{errors.designation}</InlineError>}{errors.joiningDate && <InlineError>{errors.joiningDate}</InlineError>}{errors.salonId && <InlineError>{errors.salonId}</InlineError>}
    </Section>}

    {activeStep === 2 && <Section title="Professional Details" description="Services and categories are loaded from the salon service APIs.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Specialization" value={form.professional.specialization} onChange={(specialization) => updateSection('professional', { specialization })} />
        <Field label="Professional Qualification" value={form.professional.professionalQualification} onChange={(professionalQualification) => updateSection('professional', { professionalQualification })} />
      </div>
      <ChipEditor label="Skills" values={form.professional.skills} onChange={(skills) => updateSection('professional', { skills })} placeholder="Type a skill and press Enter" />
      <div className="space-y-2"><Label>Services Assigned (multiple)</Label>
        {servicesQuery.isLoading ? <LoadingLine /> : servicesQuery.isError ? <InlineError>Unable to load salon services. {errorMessage(servicesQuery.error)}</InlineError> : services.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{services.map((service: Service) => <label key={service.id} className="flex items-center gap-2 rounded-md border border-border p-3 text-sm"><input type="checkbox" checked={form.professional.serviceIds.includes(service.id)} onChange={() => toggleValue('professional', 'serviceIds', service.id)} />{service.name}</label>)}</div> : <p className="text-sm text-muted-foreground">No active salon services available.</p>}
      </div>
      <div className="space-y-2"><Label>Service Categories</Label>
        {categoriesQuery.isLoading ? <LoadingLine /> : categoriesQuery.isError ? <InlineError>Unable to load service categories. {errorMessage(categoriesQuery.error)}</InlineError> : categories.length ? <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{categories.map((category: Category) => <label key={category.id} className="flex items-center gap-2 rounded-md border border-border p-3 text-sm"><input type="checkbox" checked={form.professional.serviceCategoryIds.includes(category.id)} onChange={() => toggleValue('professional', 'serviceCategoryIds', category.id)} />{category.name}</label>)}</div> : <p className="text-sm text-muted-foreground">No service categories available.</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <ChipEditor label="Certifications" values={form.professional.certifications} onChange={(certifications) => updateSection('professional', { certifications })} placeholder="Add a certification" />
        <ChipEditor label="Languages Known" values={form.professional.languagesKnown} onChange={(languagesKnown) => updateSection('professional', { languagesKnown })} placeholder="Add a language" />
      </div>
      <div className="space-y-2"><Label>Staff Bio</Label><Textarea maxLength={5000} value={form.professional.bio} onChange={(event) => updateSection('professional', { bio: event.target.value })} /></div>
      <div className="space-y-2"><Label>Portfolio Images</Label><Input type="file" accept="image/*" multiple onChange={handlePortfolioImages} disabled={portfolioUploading} />{portfolioUploading && <LoadingLine label="Uploading portfolio images..." />}<Textarea aria-label="Portfolio image URLs" placeholder="Uploaded image URLs, one per line" value={form.professional.portfolioImages} onChange={(event) => updateSection('professional', { portfolioImages: event.target.value })} /></div>
    </Section>}

    {activeStep === 3 && <Section title="Bank Details" description="Account numbers are encrypted by the backend and masked when read back.">
      {!canWriteBank && !editing && <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">Bank details are hidden because your role does not have permission to create or update staff bank details.</div>}
      {editing && !canViewBank && <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">This sensitive section is not available to your role.</div>}
      {(canWriteBank && (!editing || canViewBank)) && <>
        {bankHasExisting && <p className="text-sm text-muted-foreground">Saved account: {bankQuery.data?.accountNumber || existingBank?.accountNumber}. Leave the account number blank to keep the current number.</p>}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Account Holder Name" required value={form.bank.accountHolderName} onChange={(accountHolderName) => updateSection('bank', { accountHolderName })} />
          <Field label="Bank Name" required value={form.bank.bankName} onChange={(bankName) => updateSection('bank', { bankName })} />
          <Field label={bankHasExisting ? 'New Account Number (optional)' : 'Account Number'} required={!bankHasExisting} type="password" value={form.bank.accountNumber} onChange={(accountNumber) => updateSection('bank', { accountNumber })} />
          <Field label="Confirm Account Number" required={!bankHasExisting || Boolean(form.bank.accountNumber)} type="password" value={form.bank.confirmAccountNumber} onChange={(confirmAccountNumber) => updateSection('bank', { confirmAccountNumber })} />
          <Field label="IFSC Code" required value={form.bank.ifscCode} onChange={(ifscCode) => updateSection('bank', { ifscCode: ifscCode.toUpperCase() })} />
          <SelectField label="Account Type" required value={form.bank.accountType} onChange={(accountType) => updateSection('bank', { accountType })} options={[{ value: 'SAVINGS', label: 'Savings' }, { value: 'CURRENT', label: 'Current' }, { value: 'SALARY', label: 'Salary' }, { value: 'OTHER', label: 'Other' }]} />
          <Field label="Bank Branch Name" value={form.bank.branchName} onChange={(branchName) => updateSection('bank', { branchName })} />
          <Field label="UPI ID" value={form.bank.upiId} onChange={(upiId) => updateSection('bank', { upiId })} />
        </div>
        {Object.values(errors).some((error) => ['Account holder name is required.', 'Bank name is required.', 'Account number is required.', 'Enter an account number containing 8 to 20 digits.', 'Account numbers do not match.', 'Enter a valid IFSC code.', 'Select an account type.'].includes(error)) && <InlineError>{Object.values(errors).join(' ')}</InlineError>}
      </>}
    </Section>}

    {activeStep === 4 && <Section title="Salary and Commission" description="Salary and commission are stored separately by the backend.">
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4"><div><p className="font-medium">Configure Salary</p><p className="text-sm text-muted-foreground">Leave disabled when salary will be configured later.</p></div><Switch checked={form.salary.configured} onCheckedChange={(configured) => updateSection('salary', { configured })} /></div>
      {form.salary.configured && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField label="Salary Type" value={form.salary.salaryType} onChange={(salaryType) => updateSection('salary', { salaryType: salaryType as OnboardingForm['salary']['salaryType'] })} options={[{ value: 'FIXED', label: 'Fixed' }, { value: 'HOURLY', label: 'Hourly' }, { value: 'DAILY', label: 'Daily' }, { value: 'COMMISSION_BASED', label: 'Commission based' }]} />
        <Field label="Basic Salary" type="number" value={form.salary.basicSalary} onChange={(basicSalary) => updateSection('salary', { basicSalary })} />
        <Field label="Allowances" type="number" value={form.salary.allowances} onChange={(allowances) => updateSection('salary', { allowances })} />
        <Field label="Incentives" type="number" value={form.salary.incentives} onChange={(incentives) => updateSection('salary', { incentives })} />
        <SelectField label="Payment Frequency" value={form.salary.paymentFrequency} onChange={(paymentFrequency) => updateSection('salary', { paymentFrequency })} options={[{ value: 'MONTHLY', label: 'Monthly' }, { value: 'WEEKLY', label: 'Weekly' }, { value: 'DAILY', label: 'Daily' }]} />
        <SelectField label="Payment Method" value={form.salary.paymentMethod} onChange={(paymentMethod) => updateSection('salary', { paymentMethod })} options={[{ value: 'BANK_TRANSFER', label: 'Bank transfer' }, { value: 'CASH', label: 'Cash' }, { value: 'UPI', label: 'UPI' }, { value: 'CHEQUE', label: 'Cheque' }, { value: 'OTHER', label: 'Other' }]} />
        <Field label="Salary Effective Date" required type="date" value={form.salary.effectiveDate} onChange={(effectiveDate) => updateSection('salary', { effectiveDate })} />
      </div>}
      <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4"><div><p className="font-medium">Enable Commission</p><p className="text-sm text-muted-foreground">Configure commission independently of salary.</p></div><Switch checked={form.commission.enabled} onCheckedChange={(enabled) => updateSection('commission', { enabled })} /></div>
      {form.commission.enabled && <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SelectField label="Commission Type" value={form.commission.commissionType} onChange={(commissionType) => updateSection('commission', { commissionType: commissionType as OnboardingForm['commission']['commissionType'] })} options={[{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED_PER_SERVICE', label: 'Fixed amount' }, { value: 'SERVICE_WISE', label: 'Service-wise' }, { value: 'CATEGORY_WISE', label: 'Category-wise' }]} />
          <Field label="Default Percentage" type="number" value={form.commission.defaultCommissionPercent} onChange={(defaultCommissionPercent) => updateSection('commission', { defaultCommissionPercent })} />
          <Field label="Default Fixed Amount" type="number" value={form.commission.defaultFixedCommission} onChange={(defaultFixedCommission) => updateSection('commission', { defaultFixedCommission })} />
          <Field label="Commission Effective Date" required type="date" value={form.commission.effectiveDate} onChange={(effectiveDate) => updateSection('commission', { effectiveDate })} />
        </div>
        {(form.commission.commissionType === 'SERVICE_WISE' || form.commission.commissionType === 'CATEGORY_WISE') && <div className="space-y-3">
          <div className="flex items-center justify-between"><div><h3 className="font-medium">{form.commission.commissionType === 'SERVICE_WISE' ? 'Service commission rules' : 'Category commission rules'}</h3><p className="text-sm text-muted-foreground">Rates are validated and saved by the backend.</p></div><Button type="button" variant="outline" onClick={() => updateSection('commission', { rules: [...form.commission.rules, { targetId: '', targetType: form.commission.commissionType === 'SERVICE_WISE' ? 'service' : 'category', rateType: 'PERCENTAGE', rate: '' }] })}><Plus className="mr-2 h-4 w-4" />Add Rule</Button></div>
          {form.commission.rules.map((rule, index) => <div key={`${index}-${rule.targetType}`} className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]">
            <SelectField label={rule.targetType === 'service' ? 'Service' : 'Category'} value={rule.targetId} onChange={(targetId) => updateSection('commission', { rules: form.commission.rules.map((item, ruleIndex) => ruleIndex === index ? { ...item, targetId } : item) })} options={(rule.targetType === 'service' ? services : categories).map((item) => ({ value: item.id, label: item.name }))} />
            <SelectField label="Commission Type" value={rule.rateType} onChange={(rateType) => updateSection('commission', { rules: form.commission.rules.map((item, ruleIndex) => ruleIndex === index ? { ...item, rateType: rateType as 'PERCENTAGE' | 'FIXED' } : item) })} options={[{ value: 'PERCENTAGE', label: 'Percentage' }, { value: 'FIXED', label: 'Fixed amount' }]} />
            <Field label="Commission Value" type="number" value={rule.rate} onChange={(rate) => updateSection('commission', { rules: form.commission.rules.map((item, ruleIndex) => ruleIndex === index ? { ...item, rate } : item) })} />
            <Button className="self-end" type="button" variant="ghost" size="icon" aria-label="Remove commission rule" onClick={() => updateSection('commission', { rules: form.commission.rules.filter((_, ruleIndex) => ruleIndex !== index) })}><Trash2 className="h-4 w-4" /></Button>
          </div>)}
          <div className="rounded-lg bg-muted p-3 text-sm">Preview: {form.commission.rules.length} configured rules; combined entered rate values: {commissionPreview.toLocaleString()} {form.commission.rules.some((rule) => rule.rateType === 'PERCENTAGE') ? '%' : '₹'}.</div>
        </div>}
      </>}
    </Section>}

    {activeStep === 5 && <Section title="Working Schedule" description="The current API stores shared shift and break times for the selected working days.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {DAYS.map(([day, label]) => <label key={day} className="flex items-center justify-between rounded-lg border border-border p-3"><span>{label}</span><Switch checked={daySet.has(day)} onCheckedChange={(checked) => updateSection('schedule', { workingDays: checked ? [...form.schedule.workingDays, day] : form.schedule.workingDays.filter((value) => value !== day) })} /></label>)}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Shift Start" type="time" value={form.schedule.shiftStartTime} onChange={(shiftStartTime) => updateSection('schedule', { shiftStartTime })} />
        <Field label="Shift End" type="time" value={form.schedule.shiftEndTime} onChange={(shiftEndTime) => updateSection('schedule', { shiftEndTime })} />
        <Field label="Break Start" type="time" value={form.schedule.breakStartTime} onChange={(breakStartTime) => updateSection('schedule', { breakStartTime })} />
        <Field label="Break End" type="time" value={form.schedule.breakEndTime} onChange={(breakEndTime) => updateSection('schedule', { breakEndTime })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex items-center justify-between rounded-lg border border-border p-3"><Label>Appointment Availability</Label><Switch checked={form.schedule.appointmentAvailability} onCheckedChange={(appointmentAvailability) => updateSection('schedule', { appointmentAvailability })} /></div>
        <div className="flex items-center justify-between rounded-lg border border-border p-3"><Label>Leave Eligibility</Label><Switch checked={form.schedule.leaveEligibility} onCheckedChange={(leaveEligibility) => updateSection('schedule', { leaveEligibility })} /></div>
        <Field label="Maximum Daily Bookings" type="number" value={form.schedule.maximumDailyBookings} onChange={(maximumDailyBookings) => updateSection('schedule', { maximumDailyBookings })} />
      </div>
      <div className="rounded-lg bg-muted p-3 text-sm">Weekly off days are saved as the days not selected above. The backend does not currently store separate start, end, or break times per weekday.</div>
    </Section>}

    {activeStep === 6 && <Section title="Documents and Verification" description="Documents are uploaded to the backend's private staff-document storage after the staff record is saved.">
      {!canManageDocuments && <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">Document upload is not available to your role.</div>}
      {canManageDocuments && <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <SelectField label="Document Type" value={documentType} onChange={(value) => setDocumentType(value as StaffDocumentType)} options={DOCUMENT_TYPES} />
          <Field label="Document Number (optional)" value={documentNumber} onChange={setDocumentNumber} />
          <Field label="Expiry Date (optional)" type="date" value={documentExpiry} onChange={setDocumentExpiry} />
          <div className="space-y-2"><Label>Choose File</Label><Input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple onChange={addPendingDocument} disabled={!editing && false} /></div>
        </div>
        {pendingDocuments.length > 0 && <div className="space-y-2"><h3 className="font-medium">Ready to upload</h3>{pendingDocuments.map((document, index) => <div key={`${document.file.name}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"><span>{DOCUMENT_TYPES.find((item) => item.value === document.documentType)?.label}: {document.file.name} · Pending</span><Button type="button" size="sm" variant="ghost" onClick={() => setPendingDocuments((current) => current.filter((_, itemIndex) => itemIndex !== index))}><Trash2 className="h-4 w-4" /></Button></div>)}</div>}
        {editing && documentsQuery.isError && <InlineError>Unable to load existing documents. {errorMessage(documentsQuery.error)}</InlineError>}
        {editing && (documentsQuery.data || []).map((document) => <div key={document.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"><span>{DOCUMENT_TYPES.find((item) => item.value === document.documentType)?.label} · {document.originalFileName} · {document.verificationStatus} · {document.expiryDate?.slice(0, 10) || 'No expiry date'}</span><div className="flex gap-2"><Button type="button" size="sm" variant="outline" onClick={async () => { try { const blob = await staffService.downloadDocument(id!, document.id); const url = URL.createObjectURL(blob); const link = window.document.createElement('a'); link.href = url; link.target = '_blank'; link.rel = 'noreferrer'; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 30000) } catch (error) { toast.error(`Unable to preview document. ${errorMessage(error)}`) } }}>Preview</Button><Button type="button" size="sm" variant="outline" onClick={async () => { if (!window.confirm(`Delete ${document.originalFileName}?`)) return; try { await staffService.deleteDocument(id!, document.id); await queryClient.invalidateQueries({ queryKey: ['staff-documents', id] }); toast.success('Document deleted.') } catch (error) { toast.error(`Unable to delete document. ${errorMessage(error)}`) } }}>Delete</Button></div></div>)}
      </>}
      {!editing && <p className="text-sm text-muted-foreground">Files are uploaded after the staff record is created. Failed uploads will be listed in the save notification.</p>}
    </Section>}

    {activeStep === 7 && <Section title="Staff Login and Permissions" description="Login accounts and module permissions follow the backend's staff-role RBAC model.">
      <div className="rounded-lg border border-border bg-muted/40 p-4 text-sm">
        <p className="font-medium">Login access is provisioned with the staff account.</p>
        <p className="mt-1 text-muted-foreground">The staff API does not expose a separate enable-login flag. Passwords are never displayed or collected here.</p>
      </div>
      <SelectField label="Staff Role" value={form.staffRoleId} onChange={(staffRoleId) => { setForm((current) => ({ ...current, staffRoleId })); setDirty(true) }} options={staffRoles.map((role: StaffRole) => ({ value: role.id, label: role.name }))} />
      {rolesQuery.isError && <InlineError>Unable to load staff roles. {errorMessage(rolesQuery.error)}</InlineError>}
      <div className="space-y-2"><h3 className="font-medium">Module Permissions</h3>
        {selectedRole?.permissions?.length ? <div className="flex flex-wrap gap-2">{selectedRole.permissions.map(({ permission }) => <span key={permission.id} className="rounded-full bg-muted px-3 py-1 text-xs">{permission.action}</span>)}</div> : <p className="text-sm text-muted-foreground">{form.staffRoleId ? 'This role has no module permissions.' : 'Select a staff role to see its existing permissions.'}</p>}
        <p className="text-xs text-muted-foreground">Permissions are managed through the existing RBAC role configuration. They are not edited directly on a staff profile.</p>
      </div>
    </Section>}

    <div className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background/95 px-4 py-3 backdrop-blur sm:px-6">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" onClick={handleCancel}>Cancel</Button>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled title="Draft saving is not available in the staff API.">Save Draft</Button>
          {activeStep > 0 && <Button type="button" variant="outline" onClick={() => setActiveStep((current) => Math.max(current - 1, 0))}>Previous</Button>}
          {activeStep < STEPS.length - 1 ? <Button type="button" onClick={validateAndNext}>Save &amp; Continue <ArrowRight className="ml-2 h-4 w-4" /></Button> : <Button type="button" disabled={saveMutation.isPending || photoUploading || portfolioUploading} onClick={() => saveMutation.mutate()}>{saveMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}{saveMutation.isPending ? 'Saving...' : editing ? 'Update Staff' : 'Create Staff'}</Button>}
        </div>
      </div>
    </div>
  </main>
}

function InlineError({ children }: { children: ReactNode }) {
  return <p role="alert" className="text-sm text-destructive">{children}</p>
}

function LoadingLine({ label = 'Loading options...' }: { label?: string }) {
  return <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{label}</div>
}

function PageMessage({ children, error = false }: { children: ReactNode; error?: boolean }) {
  return <div className={`mx-auto max-w-4xl p-8 text-center ${error ? 'text-destructive' : 'text-muted-foreground'}`}>{children}</div>
}
