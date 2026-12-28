import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminService, type BranchWorkingDay } from '@/services/admin.service'
import { useAuthStore } from '@/store/useAuthStore'
import { userService } from '@/services/user.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { 
  GitBranch, 
  Store, 
  User, 
  MapPin, 
  Phone, 
  ArrowLeft, 
  Building2, 
  Check, 
  ChevronsUpDown, 
  Wand2, 
  Edit, 
  Plus, 
  Clock, 
  IndianRupee, 
  Clock3,
  Trash2,
  Upload,
  X,
  Loader2,
  Save
} from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { toast } from 'sonner'
import PhoneInput from 'react-phone-number-input'
import { parsePhoneNumber } from 'libphonenumber-js'
import apiClient from '@/lib/api-client'
import { cn } from '@/lib/utils'

import 'react-phone-number-input/style.css'
import '@/styles/phone-input.css'
import { AddressFields } from '@/components/shared/AddressFields'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation } from '@/i18n/i18n'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
type Weekday = typeof DAYS[number]
type DayWorkingHours = { isOpen: boolean; open: string; close: string }
type WeeklyWorkingHours = Record<Weekday, DayWorkingHours>
type WorkingHoursErrors = Partial<Record<Weekday, string[]>>

const DEFAULT_TIMINGS = DAYS.reduce((schedule, day) => ({
  ...schedule,
  [day]: { isOpen: true, open: '09:00', close: '20:00' },
}), {} as WeeklyWorkingHours)

const dayKey = (value: unknown): Weekday | undefined => {
  if (typeof value !== 'string') return undefined
  return DAYS.find((day) => day.toLowerCase() === value.trim().toLowerCase())
}

const normalizeTime = (value: unknown) => {
  if (typeof value !== 'string') return ''
  const time = value.trim()
  const twentyFourHour = time.match(/^([01]\d|2[0-3]):([0-5]\d)(?::00)?$/)
  if (twentyFourHour) return `${twentyFourHour[1]}:${twentyFourHour[2]}`
  const twelveHour = time.match(/^(0?[1-9]|1[0-2]):([0-5]\d)\s*([AP]M)$/i)
  if (!twelveHour) return ''
  const hour = Number(twelveHour[1]) % 12 + (twelveHour[3].toUpperCase() === 'PM' ? 12 : 0)
  return `${String(hour).padStart(2, '0')}:${twelveHour[2]}`
}

const normalizeTimings = (value: unknown): WeeklyWorkingHours => {
  const entries: Array<[unknown, Record<string, unknown>]> = Array.isArray(value)
    ? value.flatMap((entry) => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return []
      const row = entry as Record<string, unknown>
      return [[row.dayOfWeek ?? row.day, row]]
    })
    : value && typeof value === 'object'
      ? Object.entries(value as Record<string, unknown>).map(([day, hours]) => [
        day,
        hours && typeof hours === 'object' && !Array.isArray(hours) ? hours as Record<string, unknown> : {},
      ])
      : []

  const stored = new Map<Weekday, Record<string, unknown>>()
  entries.forEach(([rawDay, hours]) => {
    const day = dayKey(rawDay)
    if (day) stored.set(day, hours)
  })

  return DAYS.reduce((schedule, day) => {
    const saved = stored.get(day)
    if (!saved) {
      schedule[day] = { ...DEFAULT_TIMINGS[day] }
      return schedule
    }
    const openValue = saved.openTime ?? saved.open
    const closeValue = saved.closeTime ?? saved.close
    schedule[day] = {
      isOpen: saved.isOpen === undefined ? true : saved.isOpen === true || saved.isOpen === 'true',
      open: openValue === undefined || openValue === null ? '' : normalizeTime(openValue),
      close: closeValue === undefined || closeValue === null ? '' : normalizeTime(closeValue),
    }
    return schedule
  }, {} as WeeklyWorkingHours)
}

const serializeTimings = (schedule: WeeklyWorkingHours) => Object.fromEntries(
  DAYS.map((day) => [
    day.toLowerCase(),
    {
      isOpen: schedule[day].isOpen,
      open: schedule[day].open || null,
      close: schedule[day].close || null,
    },
  ]),
)

const serializeBranchWorkingHours = (schedule: WeeklyWorkingHours) => DAYS.map((day) => ({
  dayOfWeek: day.toUpperCase() as BranchWorkingDay,
  isOpen: schedule[day].isOpen,
  openTime: normalizeTime(schedule[day].open) || null,
  closeTime: normalizeTime(schedule[day].close) || null,
}))

const formatTime12Hour = (value: string) => {
  const normalized = normalizeTime(value)
  if (!normalized) return '—'
  const [hours, minutes] = normalized.split(':').map(Number)
  const suffix = hours >= 12 ? 'PM' : 'AM'
  return `${String(hours % 12 || 12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`
}

const validateTimings = (schedule: WeeklyWorkingHours): WorkingHoursErrors => {
  const errors: WorkingHoursErrors = {}
  DAYS.forEach((day) => {
    const hours = schedule[day]
    if (!hours.isOpen) return
    const dayErrors: string[] = []
    const open = normalizeTime(hours.open)
    const close = normalizeTime(hours.close)
    if (!open) dayErrors.push('opening_time_required')
    if (!close) dayErrors.push('closing_time_required')
    if (open && close && close <= open) dayErrors.push('closing_time_after_open')
    if (dayErrors.length) errors[day] = dayErrors
  })
  return errors
}

const formatValidationErrors = (value: unknown) => {
  if (!Array.isArray(value)) return ''
  return value.map((issue) => {
    if (typeof issue === 'string') return issue
    if (!issue || typeof issue !== 'object') return ''
    const row = issue as Record<string, unknown>
    const field = typeof row.field === 'string'
      ? row.field
      : Array.isArray(row.path) ? row.path.join('.') : ''
    const message = typeof row.message === 'string' ? row.message : ''
    return message ? `${field ? `${field}: ` : ''}${message}` : ''
  }).filter(Boolean).join(' ')
}

const getErrorMessage = (value: unknown) => {
  if (!value || typeof value !== 'object') return ''
  const error = value as {
    message?: unknown
    response?: { data?: { message?: unknown } }
  }
  const backendMessage = error.response?.data?.message
  if (typeof backendMessage === 'string') return backendMessage
  return typeof error.message === 'string' ? error.message : ''
}

const isNotFoundError = (value: unknown) => {
  if (!value || typeof value !== 'object') return false
  const error = value as { response?: { status?: unknown } }
  return error.response?.status === 404
}

export default function BranchForm() {
  const { id } = useParams<{ id: string }>()
  const isEdit = !!id
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { language, t } = useLanguage()
  const { user: currentUser } = useAuthStore()
  const isAdmin = currentUser?.roles.includes('ADMIN') || currentUser?.roles.includes('SUPER_ADMIN')
  const isVendor = currentUser?.roles.includes('VENDOR')

  // Basic Details
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [avgPrice, setAvgPrice] = useState(0)
  const [avgWaitTime, setAvgWaitTime] = useState(0)
  const [parentId, setParentId] = useState<string>(currentUser?.salonId || '')

  // Head Office Selection (For Admins/Vendors)
  const [parentOpen, setParentOpen] = useState(false)
  const { data: headOffices } = useQuery({
    queryKey: ['head-offices-dropdown', isAdmin, isVendor],
    queryFn: async () => {
      if (isAdmin) {
        const res = await adminService.getAllSalons({ limit: 100, filter: 'only_head_offices' });
        return res;
      }
      if (isVendor) {
        const res = await userService.getAllMySalons();
        // Filter to only HO
        return { salons: res.filter((s: any) => !s.parentId) };
      }
      return { salons: [] };
    },
    enabled: isAdmin || isVendor
  })

  // Branch Admin (Owner) Details
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>(isVendor ? currentUser?.id || 'new' : 'new')
  const [ownerOpen, setOwnerOpen] = useState(false)
  const [ownerFirstName, setOwnerFirstName] = useState('')
  const [ownerLastName, setOwnerLastName] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [ownerPhone, setOwnerPhone] = useState('')
  const [ownerPassword, setOwnerPassword] = useState('')

  // Address
  const [address, setAddress] = useState<any>({
    line1: '',
    line2: '',
    city: '',
    state: '',
    pincode: '',
    country: 'India'
  })

  // Contacts
  const [contacts, setContacts] = useState<any[]>([
    { phone: '', email: '', isPrimary: true, isWhatsapp: false }
  ])

  // Timings
  const [timings, setTimings] = useState<WeeklyWorkingHours>(DEFAULT_TIMINGS)
  const [timingErrors, setTimingErrors] = useState<WorkingHoursErrors>({})

  // Images
  const [images, setImages] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)

  // Fetch Users for assignment
  const { data: users = [] } = useQuery({
    queryKey: ['admin-users'],
    queryFn: adminService.getAllUsers,
    enabled: !isEdit
  })

  // Fetch Branch for Edit
  const { data: branchData, isLoading: isLoadingBranch } = useQuery({
    queryKey: ['branch', id],
    queryFn: () => adminService.getSalonById(id!),
    enabled: isEdit
  })

  const workingHoursQuery = useQuery({
    queryKey: ['branch-working-hours', id],
    queryFn: async () => {
      try {
        return { workingHours: await adminService.getBranchWorkingHours(id!), legacy: false }
      } catch (error) {
        if (!isNotFoundError(error)) throw error
        return { workingHours: branchData?.timings ?? {}, legacy: true }
      }
    },
    enabled: isEdit && Boolean(id) && Boolean(branchData) && branchData?.isActive !== false,
  })

  useEffect(() => {
    if (branchData) {
      setName(branchData.name)
      setDescription(branchData.description || '')
      setIsActive(branchData.isActive)
      setAvgPrice(branchData.avgPrice || 0)
      setAvgWaitTime(branchData.avgWaitTime || 0)
      setParentId(branchData.parentId || '')
      if (branchData.address) setAddress(branchData.address)
      if (branchData.isActive === false) setTimings(normalizeTimings(branchData.timings))
      setTimingErrors({})
      if (branchData.images) setImages(branchData.images.map((img: any) => img.url))
      if (branchData.contacts?.length > 0) {
        setContacts(branchData.contacts.map((c: any) => ({
          ...c,
          phone: `+${c.countryCode}${c.phone}`
        })))
      }
    }
  }, [branchData])

  useEffect(() => {
    if (workingHoursQuery.data?.workingHours) {
      setTimings(normalizeTimings(workingHoursQuery.data.workingHours))
      setTimingErrors({})
    }
  }, [workingHoursQuery.data])

  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (isEdit) {
        return adminService.updateSalon(id!, payload.salon)
      } else {
        return adminService.createBranch(parentId, payload)
      }
    },
    onSuccess: (branch) => {
      toast.success(t(isEdit ? 'modules.branch.updated' : 'modules.branch.created'))
      if (branch?.timings) setTimings(normalizeTimings(branch.timings))
      if (isEdit && id) queryClient.setQueryData(['branch', id], branch)
      queryClient.invalidateQueries({ queryKey: ['branches'] })
      queryClient.invalidateQueries({ queryKey: ['admin-filter-branches'] })
      queryClient.invalidateQueries({ queryKey: ['staff-assignment-branches'] })
      navigate('/branch')
    },
    onError: (err: any) => {
      const key = err.response?.data?.messageKey
      const details = formatValidationErrors(err.response?.data?.errors)
      const message = err.response?.data?.message
      toast.error(key && hasTranslation(language, key)
        ? t(key)
        : details || (message && !/^validation failed\.?$/i.test(message) ? message : t('modules.branch.save_error')))
    }
  })

  const workingHoursMutation = useMutation({
    mutationFn: async (schedule: WeeklyWorkingHours) => {
      if (branchData?.isActive === false || workingHoursQuery.data?.legacy) {
        const branch = await adminService.updateSalon(id!, { timings: serializeTimings(schedule) })
        return { workingHours: branch?.timings ?? serializeTimings(schedule), branch }
      }
      try {
        const workingHours = await adminService.updateBranchWorkingHours(id!, serializeBranchWorkingHours(schedule))
        return { workingHours, branch: null }
      } catch (error) {
        if (!isNotFoundError(error)) throw error
        const branch = await adminService.updateSalon(id!, { timings: serializeTimings(schedule) })
        return { workingHours: branch?.timings ?? serializeTimings(schedule), branch }
      }
    },
    onSuccess: async ({ workingHours, branch }) => {
      const savedTimings = normalizeTimings(workingHours)
      setTimings(savedTimings)
      setTimingErrors({})
      const serializedTimings = serializeTimings(savedTimings)
      queryClient.setQueryData(['branch', id], (current: Record<string, unknown> | undefined) => ({
        ...(current ?? {}),
        ...(branch ?? {}),
        timings: serializedTimings,
      }))
      queryClient.setQueryData(['branch-working-hours', id], {
        workingHours: serializeBranchWorkingHours(savedTimings),
        legacy: workingHoursQuery.data?.legacy ?? false,
      })
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['branch', id] }),
        queryClient.invalidateQueries({ queryKey: ['branches'] }),
      ])
      toast.success(t('modules.branch.working_hours_updated_success', 'Branch working hours updated successfully.'))
    },
    onError: (err: any) => {
      const details = formatValidationErrors(err.response?.data?.errors)
      const message = err.response?.data?.message
      toast.error(details || (message && !/^validation failed\.?$/i.test(message)
        ? message
        : t('modules.branch.save_error')))
    },
  })

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files?.length) return;
    if (images.length >= 10) {
      toast.error(t('modules.salon.image_limit'));
      return;
    }
    setUploading(true);
    try {
      const file = e.target.files[0];
      const formData = new FormData();
      formData.append('file', file);
      const res = await apiClient.post('/upload?folder=salon-images', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      if (res.data.success) {
        setImages([...images, res.data.data.url]);
        toast.success(t('modules.branch.image_uploaded'));
      }
    } catch (err) {
      toast.error(t('modules.branch.upload_failed'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    if (!parentId) {
      toast.error(t('modules.branch.select_parent_required'))
      return
    }

    if (!isEdit) {
      const errors = validateTimings(timings)
      setTimingErrors(errors)
      if (Object.keys(errors).length) return
    }

    const line2 = String(address.line2 ?? '').trim()
    const latitudeValue = String(address.latitude ?? '').trim()
    const longitudeValue = String(address.longitude ?? '').trim()
    const latitude = Number(latitudeValue)
    const longitude = Number(longitudeValue)
    if (!line2) {
      toast.error(t('modules.branch.address_line2_required'))
      return
    }
    if (!latitudeValue || !longitudeValue
      || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
      || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
      toast.error(t('modules.branch.valid_coordinates_required'))
      return
    }

    // Parse contacts
    const parsedContacts = contacts.map(c => {
      const email = typeof c.email === 'string' ? c.email.trim() : ''
      const { email: _email, ...contact } = c
      let parsedPhone: Record<string, string> = {}
      try {
        if (c.phone) {
          const phoneNumber = parsePhoneNumber(c.phone)
          if (phoneNumber) {
            parsedPhone = {
              phone: phoneNumber.nationalNumber,
              countryCode: phoneNumber.countryCallingCode
            }
          }
        }
      } catch (e) {}
      return {
        ...contact,
        ...parsedPhone,
        ...(email ? { email } : {}),
      }
    })

    const payload: any = {
      salon: {
        name,
        description,
        isActive,
        avgPrice,
        avgWaitTime,
        ...(!isEdit ? { timings: serializeTimings(timings) } : {}),
        address: {
          ...address,
          line2,
          latitude,
          longitude,
        },
        contacts: parsedContacts,
        images
      }
    }

    if (!isEdit) {
      if (selectedOwnerId !== 'new') {
        payload.user = { id: selectedOwnerId }
      } else {
        // Parse owner phone
        let oPhone = ownerPhone
        let oCountryCode = '91'
        let oNumber = oPhone
        try {
          const pn = parsePhoneNumber(oPhone)
          if (pn) {
            oCountryCode = pn.countryCallingCode as string
            oNumber = pn.nationalNumber as string
          }
        } catch (e) {}

        payload.user = {
          firstName: ownerFirstName,
          lastName: ownerLastName,
          email: ownerEmail,
          phone: oNumber,
          countryCode: oCountryCode,
          password: ownerPassword
        }
      }
    }

    saveMutation.mutate(payload)
  }

  const updateDayHours = (day: Weekday, updates: Partial<DayWorkingHours>) => {
    setTimings((current) => ({ ...current, [day]: { ...current[day], ...updates } }))
    setTimingErrors((current) => ({ ...current, [day]: undefined }))
  }

  const copyMondayHours = (days: Weekday[]) => {
    setTimings((current) => {
      const monday = current.Monday
      return days.reduce((next, day) => ({
        ...next,
        [day]: { ...next[day], open: monday.open, close: monday.close },
      }), { ...current })
    })
    setTimingErrors((current) => {
      const next = { ...current }
      days.forEach((day) => { delete next[day] })
      return next
    })
  }

  const handleSaveWorkingHours = () => {
    const errors = validateTimings(timings)
    setTimingErrors(errors)
    if (Object.keys(errors).length) return
    if (isEdit && id && !workingHoursMutation.isPending) {
      workingHoursMutation.mutate(timings)
    }
  }

  const generatePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*'
    let pass = ''
    for (let i = 0; i < 12; i++) pass += chars[Math.floor(Math.random() * chars.length)]
    setOwnerPassword(pass)
  }

  if (isEdit && (isLoadingBranch || Boolean(branchData && branchData.isActive !== false && workingHoursQuery.isLoading))) {
    return <div className="p-8 text-center text-muted-foreground"><Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" /> {t('modules.branch.details_loading')}</div>
  }

  const isWorkingHoursUnavailable = isEdit && branchData?.isActive !== false && workingHoursQuery.isError

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500 space-y-8">
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigate('/branch')} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4 mr-2" /> {t('modules.branch.back_branches')}
        </Button>
      </div>

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
          {isEdit ? <Edit className="h-8 w-8 text-primary" /> : <GitBranch className="h-8 w-8 text-primary" />}
          {isEdit ? t('modules.branch.edit_title') : t('modules.branch.create_title')}
        </h1>
        <p className="text-muted-foreground mt-2">
          {isEdit ? t('modules.branch.edit_description') : t('modules.branch.create_description')}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Hierarchy Section */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <Building2 className="h-5 w-5" />
            {t('modules.branch.hierarchy')}
          </div>
          <div className="p-6">
            <div className="max-w-md space-y-2">
              <Label>{t('modules.branch.parent_salon')} *</Label>
              {(isAdmin || isVendor) ? (
                <Popover open={parentOpen} onOpenChange={setParentOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={parentOpen} className="w-full justify-between bg-background">
                      {parentId ? headOffices?.salons?.find((h: any) => h.id === parentId)?.name : t('modules.branch.select_head_office')}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[300px] p-0">
                    <Command>
                      <CommandInput placeholder={t('modules.branch.search_head_office')} />
                      <CommandList>
                        <CommandEmpty>{t('modules.branch.no_head_office')}</CommandEmpty>
                        <CommandGroup>
                          {headOffices?.salons?.map((h: any) => (
                            <CommandItem key={h.id} value={h.name} onSelect={() => { setParentId(h.id); setParentOpen(false); }}>
                              <Check className={cn("mr-2 h-4 w-4", parentId === h.id ? "opacity-100" : "opacity-0")} />
                              {h.name}
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              ) : (
                <div className="flex items-center gap-3 p-3 rounded-md bg-muted/50 border border-border">
                  <Store className="h-5 w-5 text-primary" />
                  <div>
                    <p className="font-semibold">{headOffices?.salons?.find((h: any) => h.id === parentId)?.name || t('modules.branch.loading_head_office')}</p>
                    <p className="text-xs text-muted-foreground">{t('modules.branch.assigned_head_office')}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Basic Information */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <Store className="h-5 w-5" />
            {t('modules.branch.information')}
          </div>
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label>{t('modules.branch.name')} *</Label>
              <Input required value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Zippsalon Midtown" />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label className="flex items-center gap-2"><IndianRupee className="h-3 w-3" /> {t('modules.salon.avg_price')}</Label>
                <Input type="number" value={avgPrice} onChange={e => setAvgPrice(Number(e.target.value))} />
              </div>
              <div className="space-y-2">
                <Label className="flex items-center gap-2"><Clock3 className="h-3 w-3" /> {t('modules.salon.wait_time')}</Label>
                <Input type="number" value={avgWaitTime} onChange={e => setAvgWaitTime(Number(e.target.value))} />
              </div>
            </div>
            <div className="md:col-span-2 space-y-2">
              <Label>{t('modules.salon.description_label')}</Label>
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t('modules.branch.short_description')} />
            </div>
            <div className="flex items-center gap-3 pt-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              <Label className="cursor-pointer">{t('modules.branch.active_accepting_bookings')}</Label>
            </div>
          </div>
        </div>

        {/* Branch Admin (Owner/Manager) - Only on Create */}
        {!isEdit && (
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
              <User className="h-5 w-5" />
              {t('modules.branch.administrator')}
            </div>
            <div className="p-6">
              <div className="mb-6 max-w-md space-y-2">
                <Label>{t('modules.branch.select_user_admin')}</Label>
                <Popover open={ownerOpen} onOpenChange={setOwnerOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={ownerOpen} className="w-full justify-between bg-background">
                      {selectedOwnerId === 'new' ? `+ ${t('modules.branch.create_branch_admin')}` : users.find((u: any) => u.id === selectedOwnerId)?.email}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[300px] p-0">
                    <Command>
                      <CommandInput placeholder={t('modules.salon.search_users')} />
                      <CommandList>
                        <CommandEmpty>{t('modules.salon.no_users')}</CommandEmpty>
                        <CommandGroup>
                          <CommandItem value="new" onSelect={() => { setSelectedOwnerId('new'); setOwnerOpen(false); }}>
                            <Plus className="mr-2 h-4 w-4" /> <span className="font-medium text-primary">{t('modules.branch.new_branch_admin')}</span>
                          </CommandItem>
                          {users.map((u: any) => (
                            <CommandItem key={u.id} value={u.email} onSelect={() => { setSelectedOwnerId(u.id); setOwnerOpen(false); }}>
                              <Check className={cn("mr-2 h-4 w-4", selectedOwnerId === u.id ? "opacity-100" : "opacity-0")} />
                              {u.firstName} {u.lastName} ({u.email})
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
              </div>

              {selectedOwnerId === 'new' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-6 border-t border-border/50 animate-in slide-in-from-top-2">
                  <div className="space-y-2">
                    <Label>{t('modules.salon.first_name')} *</Label>
                    <Input required value={ownerFirstName} onChange={e => setOwnerFirstName(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('modules.salon.last_name')}</Label>
                    <Input value={ownerLastName} onChange={e => setOwnerLastName(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('modules.salon.email_address')} *</Label>
                    <Input required type="email" value={ownerEmail} onChange={e => setOwnerEmail(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label>{t('modules.salon.phone_number')} *</Label>
                    <PhoneInput international defaultCountry="IN" countries={['IN']} value={ownerPhone} onChange={(val) => setOwnerPhone(val || '')} className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-within:ring-1 focus-within:ring-ring" />
                  </div>
                  <div className="space-y-2 md:col-span-2 max-w-md">
                    <Label>{t('modules.salon.temporary_password')} *</Label>
                    <div className="flex gap-2">
                      <Input required value={ownerPassword} onChange={e => setOwnerPassword(e.target.value)} />
                      <Button type="button" variant="outline" onClick={generatePassword}><Wand2 className="h-4 w-4" /></Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Salon Hours */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="flex flex-col gap-4 border-b border-border bg-muted/20 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="flex items-center gap-2 font-semibold text-primary">
                <Clock className="h-5 w-5" />
                {t('modules.branch.working_hours_title')}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">{t('modules.branch.working_hours_description')}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" disabled={isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending} onClick={() => copyMondayHours([...DAYS])}>
                {t('modules.branch.apply_monday_all_days')}
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending} onClick={() => copyMondayHours(DAYS.slice(0, 5))}>
                {t('modules.branch.apply_weekdays')}
              </Button>
            </div>
          </div>
          {workingHoursQuery.isError && branchData?.isActive !== false && (
            <div role="alert" className="flex flex-col gap-3 border-b border-destructive/20 bg-destructive/5 px-5 py-4 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <span>
                {t('modules.branch.working_hours_load_error', 'Unable to load branch working hours.')}
                {getErrorMessage(workingHoursQuery.error) ? ` ${getErrorMessage(workingHoursQuery.error)}` : ''}
              </span>
              <Button type="button" size="sm" variant="outline" onClick={() => void workingHoursQuery.refetch()}>
                {t('modules.branch.retry', 'Retry')}
              </Button>
            </div>
          )}
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-6 lg:grid-cols-3">
            {DAYS.map((day) => (
              <div key={day} className="space-y-4 rounded-xl border border-border/70 bg-card p-4 shadow-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{day}</span>
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      'rounded-full px-2.5 py-1 text-[10px] font-bold uppercase',
                      timings[day].isOpen ? 'bg-emerald-500/10 text-emerald-700' : 'bg-muted text-muted-foreground',
                    )}>
                      {timings[day].isOpen ? t('modules.branch.opened') : t('modules.branch.closed')}
                    </span>
                    <Switch
                      checked={timings[day].isOpen}
                      disabled={isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending}
                      aria-label={`${day} ${timings[day].isOpen ? t('modules.branch.opened') : t('modules.branch.closed')}`}
                      onCheckedChange={(isOpen) => updateDayHours(day, { isOpen })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor={`hours-open-${day.toLowerCase()}`} className="text-xs font-medium text-muted-foreground">{t('modules.branch.opening_time')}</Label>
                    <Input
                      id={`hours-open-${day.toLowerCase()}`}
                      type="time"
                      step={60}
                      value={timings[day].open}
                      disabled={!timings[day].isOpen || isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending}
                      aria-invalid={Boolean(timingErrors[day]?.some((error) => error.includes('opening')))}
                      onChange={(event) => updateDayHours(day, { open: normalizeTime(event.target.value) })}
                      className="h-10"
                    />
                    <p className="text-xs tabular-nums text-muted-foreground">{timings[day].open ? formatTime12Hour(timings[day].open) : t('modules.branch.select_time')}</p>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor={`hours-close-${day.toLowerCase()}`} className="text-xs font-medium text-muted-foreground">{t('modules.branch.closing_time')}</Label>
                    <Input
                      id={`hours-close-${day.toLowerCase()}`}
                      type="time"
                      step={60}
                      value={timings[day].close}
                      disabled={!timings[day].isOpen || isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending}
                      aria-invalid={Boolean(timingErrors[day]?.some((error) => error.includes('closing')))}
                      onChange={(event) => updateDayHours(day, { close: normalizeTime(event.target.value) })}
                      className="h-10"
                    />
                    <p className="text-xs tabular-nums text-muted-foreground">{timings[day].close ? formatTime12Hour(timings[day].close) : t('modules.branch.select_time')}</p>
                  </div>
                </div>
                {!!timingErrors[day]?.length && (
                  <ul role="alert" className="space-y-1 text-xs text-destructive">
                    {timingErrors[day]?.map((error) => <li key={error}>{t(`modules.branch.${error}`)}</li>)}
                  </ul>
                )}
              </div>
            ))}
          </div>
          <div className="flex flex-col gap-3 border-t bg-muted/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-sm text-muted-foreground">
              {isEdit ? t('modules.branch.save_schedule_without_leaving') : t('modules.branch.hours_saved_with_branch')}
            </p>
            {isEdit && (
              <Button
                type="button"
                onClick={handleSaveWorkingHours}
                disabled={isWorkingHoursUnavailable || workingHoursMutation.isPending || saveMutation.isPending}
                className="w-full sm:w-auto"
              >
                {workingHoursMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                {workingHoursMutation.isPending ? t('modules.branch.saving_working_hours') : t('modules.branch.save_working_hours')}
              </Button>
            )}
          </div>
        </div>

        {/* Location & Address */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <MapPin className="h-5 w-5" />
            {t('modules.branch.location_address')}
          </div>
          <div className="p-6">
            <AddressFields 
              values={address}
              onChange={(updates) => setAddress((prev: any) => ({ ...prev, ...updates }))}
              requiredLine2
            />
            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="branch-latitude">{t('modules.branch.latitude')} *</Label>
                <Input
                  id="branch-latitude"
                  type="number"
                  min="-90"
                  max="90"
                  step="any"
                  required
                  value={address.latitude ?? ''}
                  onChange={(event) => setAddress((current: any) => ({ ...current, latitude: event.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch-longitude">{t('modules.branch.longitude')} *</Label>
                <Input
                  id="branch-longitude"
                  type="number"
                  min="-180"
                  max="180"
                  step="any"
                  required
                  value={address.longitude ?? ''}
                  onChange={(event) => setAddress((current: any) => ({ ...current, longitude: event.target.value }))}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Contact Details */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between font-semibold text-primary">
            <div className="flex items-center gap-2">
              <Phone className="h-5 w-5" />
              {t('modules.branch.contact_details')}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setContacts([...contacts, { phone: '', email: '', isPrimary: false, isWhatsapp: false }])}>
              <Plus className="h-4 w-4 mr-1" /> {t('modules.branch.add_contact')}
            </Button>
          </div>
          <div className="p-6 space-y-4">
            {contacts.map((c, i) => (
              <div key={i} className="flex flex-col md:flex-row items-start md:items-center gap-4 p-4 rounded-xl bg-card border border-border/60 transition-colors hover:border-primary/30 group">
                <div className="flex-1 w-full grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground">{t('modules.salon.phone_number')}</Label>
                    <PhoneInput international defaultCountry="IN" countries={['IN']} value={c.phone} onChange={(val) => {
                      const newContacts = [...contacts];
                      newContacts[i].phone = val || '';
                      setContacts(newContacts);
                    }} className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-within:ring-1 focus-within:ring-ring" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground">{t('modules.branch.email_optional')}</Label>
                    <Input type="email" value={c.email} onChange={e => {
                      const newContacts = [...contacts];
                      newContacts[i].email = e.target.value;
                      setContacts(newContacts);
                    }} className="h-9 text-sm" />
                  </div>
                </div>
                <div className="flex items-center gap-4 px-2">
                  <div className="flex items-center gap-2">
                    <Switch checked={c.isPrimary} onCheckedChange={(checked) => {
                      const newContacts = contacts.map((contact, idx) => ({
                        ...contact,
                        isPrimary: idx === i ? checked : (checked ? false : contact.isPrimary)
                      }));
                      setContacts(newContacts);
                    }} />
                    <span className="text-xs font-medium">{t('modules.branch.primary')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={c.isWhatsapp} onCheckedChange={(checked) => {
                      const newContacts = [...contacts];
                      newContacts[i].isWhatsapp = checked;
                      setContacts(newContacts);
                    }} />
                    <span className="text-xs font-medium">{t('modules.branch.whatsapp')}</span>
                  </div>
                </div>
                {i > 0 && (
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => setContacts(contacts.filter((_, idx) => idx !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Gallery */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between font-semibold text-primary">
            <div className="flex items-center gap-2">
              <Upload className="h-5 w-5" />
              {t('modules.branch.gallery')}
            </div>
            <span className="text-xs text-muted-foreground font-normal">{images.length} / 10 images</span>
          </div>
          <div className="p-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {images.map((url, i) => (
                <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-border group shadow-sm">
                  <img src={url} alt={`Branch ${i}`} className="w-full h-full object-cover transition-transform group-hover:scale-110" />
                  <button type="button" onClick={() => setImages(images.filter((_, idx) => idx !== i))} className="absolute top-2 right-2 p-1.5 bg-destructive/90 text-white rounded-full opacity-0 group-hover:opacity-100 transition-all hover:bg-destructive">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {images.length < 10 && (
                <label className={cn("flex flex-col items-center justify-center aspect-square rounded-xl border-2 border-dashed border-border/50 cursor-pointer hover:border-primary hover:bg-primary/5 transition-all group", uploading && "opacity-50 cursor-not-allowed")}>
                  <div className="p-3 rounded-full bg-muted group-hover:bg-primary/20 transition-colors">
                    {uploading ? <Loader2 className="h-6 w-6 animate-spin text-primary" /> : <Plus className="h-6 w-6 text-muted-foreground group-hover:text-primary" />}
                  </div>
                  <span className="text-[10px] mt-2 uppercase font-bold text-muted-foreground group-hover:text-primary">{t('modules.branch.add_image')}</span>
                  <input type="file" className="hidden" accept="image/*" onChange={handleImageUpload} disabled={uploading} />
                </label>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 left-0 right-0 p-4 bg-background/95 backdrop-blur-sm border-t border-border z-10 flex justify-end gap-4 mt-12 -mx-8">
          <div className="flex justify-end gap-4 max-w-7xl mx-auto w-full px-8">
            <Button type="button" variant="ghost" onClick={() => navigate('/branch')}>Cancel</Button>
            <Button type="submit" size="lg" disabled={saveMutation.isPending || workingHoursMutation.isPending} className="min-w-[180px] shadow-lg shadow-primary/20">
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
              {isEdit ? t('modules.category.save_changes') : t('modules.branch.create')}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
