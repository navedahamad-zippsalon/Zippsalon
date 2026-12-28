import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminService } from '@/services/admin.service'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { Label } from '@/components/ui/label'
import { 
  Store, 
  User, 
  MapPin, 
  Phone, 
  ArrowLeft, 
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
  Save,
  Sparkles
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
import { generativeService } from '@/services/generative.service'
import { useLanguage } from '@/i18n/useLanguage'
import { hasTranslation } from '@/i18n/i18n'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
type SalonDay = typeof DAYS[number];
type SalonTiming = { isOpen: boolean; open: string; close: string };
const DEFAULT_TIMINGS: Record<string, SalonTiming> = DAYS.reduce((acc, day) => ({
  ...acc,
  [day]: { isOpen: true, open: '09:00', close: '20:00' }
}), {} as Record<string, SalonTiming>);

const normalizeSalonDay = (value: string): SalonDay | undefined => {
  const day = value.trim().toLowerCase();
  const aliases: Record<string, SalonDay> = {
    mon: 'Monday',
    tue: 'Tuesday',
    wed: 'Wednesday',
    thu: 'Thursday',
    fri: 'Friday',
    sat: 'Saturday',
    sun: 'Sunday',
  };
  return DAYS.find(candidate => candidate.toLowerCase() === day) || aliases[day];
};

const salonTimingEntries = (value: unknown): Array<[string, Record<string, unknown>]> => {
  const root = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
  const source = root && 'workingHours' in root ? root.workingHours : value;
  if (Array.isArray(source)) {
    return source.flatMap(item => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const row = item as Record<string, unknown>;
      const day = row.dayOfWeek ?? row.day;
      return typeof day === 'string' ? [[day, row]] : [];
    });
  }
  if (!source || typeof source !== 'object') return [];
  return Object.entries(source as Record<string, unknown>).flatMap(([day, item]) => (
    item && typeof item === 'object' && !Array.isArray(item)
      ? [[day, item as Record<string, unknown>]]
      : []
  ));
};

const getUnconfiguredSalonDays = (value: unknown): SalonDay[] => {
  const configuredDays = new Set<SalonDay>();
  salonTimingEntries(value).forEach(([rawDay, hours]) => {
    const day = normalizeSalonDay(rawDay);
    const isExplicitlyClosed = hours.isOpen === false || hours.isOpen === 'false';
    const open = hours.openTime ?? hours.open;
    const close = hours.closeTime ?? hours.close;
    const hasCompleteTimes = typeof open === 'string' && Boolean(open.trim())
      && typeof close === 'string' && Boolean(close.trim());
    if (day && (isExplicitlyClosed || hasCompleteTimes)) {
      configuredDays.add(day);
    }
  });
  return DAYS.filter(day => !configuredDays.has(day));
};

const normalizeSalonTimings = (value: unknown): Record<string, SalonTiming> => {
  const timings = Object.fromEntries(DAYS.map(day => [
    day,
    { ...DEFAULT_TIMINGS[day], isOpen: false },
  ])) as Record<string, SalonTiming>;
  const entries = salonTimingEntries(value);
  entries.sort(([left], [right]) => Number(normalizeSalonDay(left) === left) - Number(normalizeSalonDay(right) === right));
  entries.forEach(([rawDay, hours]) => {
    const day = normalizeSalonDay(rawDay);
    if (!day) return;
    const configuredOpen = hours.isOpen;
    const hasConfiguredTime = typeof hours.open === 'string'
      || typeof hours.close === 'string'
      || typeof hours.openTime === 'string'
      || typeof hours.closeTime === 'string';
    timings[day] = {
      isOpen: configuredOpen === true || configuredOpen === 'true'
        ? true
        : configuredOpen === false || configuredOpen === 'false'
          ? false
          : hasConfiguredTime,
      open: typeof hours.open === 'string'
        ? hours.open
        : typeof hours.openTime === 'string' ? hours.openTime : timings[day].open,
      close: typeof hours.close === 'string'
        ? hours.close
        : typeof hours.closeTime === 'string' ? hours.closeTime : timings[day].close,
    };
  });

  return timings;
};

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api/v1'
const API_ORIGIN = (() => {
  try {
    return new URL(API_BASE_URL).origin
  } catch {
    return ''
  }
})()

const imageUrl = (value: unknown): string | null => {
  if (typeof value === 'string') return value.trim() || null
  if (!value || typeof value !== 'object') return null
  const image = value as { url?: unknown; imageUrl?: unknown; path?: unknown }
  return imageUrl(image.url ?? image.imageUrl ?? image.path)
}

const normalizeSalonImages = (value: unknown): string[] => {
  const images = Array.isArray(value)
    ? value
    : value && typeof value === 'object' && Array.isArray((value as { images?: unknown[] }).images)
      ? (value as { images: unknown[] }).images
      : []
  return images.map(imageUrl).filter((url): url is string => Boolean(url))
}

const resolveImageUrl = (url: string) => {
  if (/^(https?:|data:|blob:)/i.test(url)) return url
  return `${API_ORIGIN}${url.startsWith('/') ? url : `/${url}`}`
}

export default function SalonForm() {
  const { id } = useParams<{ id: string }>()
  const isEdit = !!id
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { language, t } = useLanguage()

  // Basic Details
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [isActive, setIsActive] = useState(true)
  const [avgPrice, setAvgPrice] = useState(0)
  const [avgWaitTime, setAvgWaitTime] = useState(0)

  // Owner Selection
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>('new')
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
  const [timings, setTimings] = useState<any>(DEFAULT_TIMINGS)
  const [defaultHoursAppliedForSalonId, setDefaultHoursAppliedForSalonId] = useState<string | null>(null)

  // Images
  const [images, setImages] = useState<string[]>([])
  const [uploading, setUploading] = useState(false)
  const [aiPrompt, setAiPrompt] = useState('')
  const [isGenerating, setIsGenerating] = useState(false)

  // Fetch Users
  const { data: users = [] } = useQuery({
    queryKey: ['admin-users'],
    queryFn: adminService.getAllUsers,
    enabled: !isEdit
  })

  // Fetch Salon for Edit
  const { data: salonData, isLoading: isLoadingSalon } = useQuery({
    queryKey: ['salon', id],
    queryFn: () => adminService.getSalonById(id!),
    enabled: isEdit
  })

  useEffect(() => {
    if (salonData) {
      setName(salonData.name)
      setDescription(salonData.description || '')
      setIsActive(salonData.isActive)
      setAvgPrice(salonData.avgPrice || 0)
      setAvgWaitTime(salonData.avgWaitTime || 0)
      if (salonData.address) setAddress(salonData.address)
      setTimings(normalizeSalonTimings(salonData.timings))
      setImages(normalizeSalonImages(salonData.images ?? salonData.gallery))
      if (salonData.contacts?.length > 0) {
        setContacts(salonData.contacts.map((c: any) => ({
          ...c,
          phone: `+${c.countryCode}${c.phone}`
        })))
      }
    }
  }, [salonData])
  const unconfiguredTimingDays = isEdit && salonData ? getUnconfiguredSalonDays(salonData.timings) : []
  const showUnconfiguredHoursNotice = unconfiguredTimingDays.length > 0
    && defaultHoursAppliedForSalonId !== id

  const saveMutation = useMutation({
    mutationFn: async (payload: any) => {
      if (isEdit) {
        return adminService.updateSalon(id!, payload.salon)
      } else {
        return adminService.createSalon(payload)
      }
    },
    onSuccess: () => {
      toast.success(t(isEdit ? 'modules.salon.toast_updated' : 'modules.salon.toast_created'))
      queryClient.invalidateQueries({ queryKey: ['salons'] })
      navigate('/salons')
    },
    onError: (err: any) => {
      const key = err.response?.data?.messageKey
      toast.error(key && hasTranslation(language, key) ? t(key) : language === 'en' && err.response?.data?.message ? err.response.data.message : t('modules.salon.toast_save_error'))
    }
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
        const uploadedUrl = imageUrl(res.data?.data?.url ?? res.data?.data?.imageUrl ?? res.data?.url)
        if (uploadedUrl) setImages((current) => current.length >= 10 ? current : [...current, uploadedUrl])
        toast.success(t('modules.salon.image_uploaded'));
      }
    } catch (err) {
      toast.error(t('modules.salon.image_upload_failed'));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleGenerateImage = async () => {
    const prompt = aiPrompt.trim() || [name.trim(), description.trim(), address.city.trim(), address.state.trim()]
      .filter(Boolean)
      .join(', ')
    if (!prompt) {
      toast.error(t('modules.salon.ai_prompt_required'))
      return
    }
    if (isGenerating) return
    setIsGenerating(true)
    try {
      const imageUrl = await generativeService.generateImage(`Professional salon interior and branding for ${prompt}`)
      setImages((current) => current.length >= 10 ? current : [...current, imageUrl])
      setAiPrompt('')
      toast.success(t('modules.salon.ai_generated'))
    } catch (error) {
      const response = (error as { response?: { status?: number; data?: { message?: string } } }).response
      const message = response?.status === 429
        ? t('modules.salon.ai_rate_limit')
        : response?.status === 403
          ? t('modules.salon.ai_forbidden')
          : language === 'en'
            ? response?.data?.message || (error instanceof Error ? error.message : t('modules.salon.ai_error'))
            : t('modules.salon.ai_error')
      toast.error(message)
    } finally {
      setIsGenerating(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    // Parse contacts
    const parsedContacts = contacts.map(c => {
      try {
        if (c.phone) {
          const phoneNumber = parsePhoneNumber(c.phone)
          if (phoneNumber) {
            return {
              ...c,
              phone: phoneNumber.nationalNumber,
              countryCode: phoneNumber.countryCallingCode
            }
          }
        }
      } catch (e) {}
      return c
    })

    const payload: any = {
      salon: {
        name,
        description,
        isActive,
        avgPrice,
        avgWaitTime,
        timings,
        address,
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

  const generatePassword = () => {
    const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*'
    let pass = ''
    for (let i = 0; i < 12; i++) pass += chars[Math.floor(Math.random() * chars.length)]
    setOwnerPassword(pass)
  }

  if (isEdit && isLoadingSalon) {
    return <div className="p-8 text-center text-muted-foreground"><Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" /> {t('modules.salon.details_loading')}</div>
  }

  return (
    <div className="p-8 max-w-7xl mx-auto animate-in fade-in duration-500 space-y-8">
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigate('/salons')} className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4 mr-2" /> {t('modules.salon.back')}
        </Button>
      </div>

      <div className="mb-8">
        <h1 className="text-3xl font-bold text-foreground flex items-center gap-3">
          {isEdit ? <Edit className="h-8 w-8 text-primary" /> : <Store className="h-8 w-8 text-primary" />}
          {isEdit ? t('modules.salon.edit_title') : t('modules.salon.create_title')}
        </h1>
        <p className="text-muted-foreground mt-2">
          {isEdit ? t('modules.salon.edit_description') : t('modules.salon.create_description')}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Basic Information */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <Store className="h-5 w-5" />
            {t('modules.salon.information')}
          </div>
          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <Label>{t('modules.salon.name')} *</Label>
              <Input required value={name} onChange={e => setName(e.target.value)} placeholder={t('modules.salon.name_placeholder')} />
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
              <Textarea value={description} onChange={e => setDescription(e.target.value)} placeholder={t('modules.salon.short_description')} />
            </div>
            <div className="flex items-center gap-3 pt-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} />
              <Label className="cursor-pointer">{t('modules.salon.active_visible')}</Label>
            </div>
          </div>
        </div>

        {/* Owner Assignment - Only on Create */}
        {!isEdit && (
          <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
            <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
              <User className="h-5 w-5" />
              {t('modules.salon.owner_assignment')}
            </div>
            <div className="p-6">
              <div className="mb-6 max-w-md space-y-2">
                <Label>{t('modules.salon.select_user_owner')}</Label>
                <Popover open={ownerOpen} onOpenChange={setOwnerOpen}>
                  <PopoverTrigger asChild>
                    <Button variant="outline" role="combobox" aria-expanded={ownerOpen} className="w-full justify-between bg-background">
                      {selectedOwnerId === 'new' ? `+ ${t('modules.salon.create_owner_user')}` : users.find((u: any) => u.id === selectedOwnerId)?.email}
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
                            <Plus className="mr-2 h-4 w-4" /> <span className="font-medium text-primary">{t('modules.salon.new_owner_user')}</span>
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
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <Clock className="h-5 w-5" />
            {t('modules.salon.store_hours')}
          </div>
          {!isEdit && (
            <p className="px-6 pt-4 text-sm text-muted-foreground">
              {t('modules.salon.new_salon_hours_notice', 'New salons start with 09:00-20:00 hours every day. Adjust the schedule or mark closed days before creating.')}
            </p>
          )}
          {showUnconfiguredHoursNotice && (
            <div role="status" className="mx-6 mt-4 flex flex-col gap-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                {t(
                  'modules.salon.unconfigured_hours_notice',
                  'No hours are saved for {{days}}. Apply the default 09:00-20:00 hours or configure those days manually.',
                  { days: unconfiguredTimingDays.join(', ') },
                )}
              </p>
              <Button
                type="button"
                variant="outline"
                className="shrink-0"
                onClick={() => {
                  setTimings((current: Record<SalonDay, SalonTiming>) => ({
                    ...current,
                    ...Object.fromEntries(unconfiguredTimingDays.map(day => [day, { ...DEFAULT_TIMINGS[day] }])),
                  }))
                  setDefaultHoursAppliedForSalonId(id || null)
                }}
              >
                {t('modules.salon.apply_default_hours', 'Apply default hours')}
              </Button>
            </div>
          )}
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {DAYS.map((day) => (
              <div key={day} className="p-4 rounded-xl border border-border/50 bg-muted/20 space-y-3 transition-all hover:bg-muted/30">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{day}</span>
                  <div className="flex items-center gap-2">
                    <span className={cn("text-[10px] font-bold uppercase", timings[day]?.isOpen ? "text-primary" : "text-muted-foreground")}>
                      {timings[day]?.isOpen ? t('modules.salon.opened') : t('modules.salon.closed')}
                    </span>
                    <Switch 
                      checked={timings[day]?.isOpen} 
                      onCheckedChange={(val) => setTimings({...timings, [day]: {...timings[day], isOpen: val}})} 
                    />
                  </div>
                </div>
                {timings[day]?.isOpen && (
                  <div className="grid grid-cols-2 gap-2 animate-in fade-in slide-in-from-top-1 duration-300">
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-bold text-muted-foreground">{t('modules.salon.open')}</Label>
                      <Input type="time" value={timings[day].open} onChange={e => setTimings({...timings, [day]: {...timings[day], open: e.target.value}})} className="h-8 text-xs" />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] uppercase font-bold text-muted-foreground">{t('modules.salon.close')}</Label>
                      <Input type="time" value={timings[day].close} onChange={e => setTimings({...timings, [day]: {...timings[day], close: e.target.value}})} className="h-8 text-xs" />
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Location & Address */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center gap-2 font-semibold text-primary">
            <MapPin className="h-5 w-5" />
            {t('modules.salon.location_address')}
          </div>
          <div className="p-6">
            <AddressFields 
              values={address}
              onChange={(updates) => setAddress((prev: any) => ({ ...prev, ...updates }))}
            />
          </div>
        </div>

        {/* Contact Details */}
        <div className="bg-card border border-border rounded-xl shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border bg-muted/20 flex items-center justify-between font-semibold text-primary">
            <div className="flex items-center gap-2">
              <Phone className="h-5 w-5" />
              {t('modules.salon.contact_details')}
            </div>
            <Button type="button" variant="outline" size="sm" onClick={() => setContacts([...contacts, { phone: '', email: '', isPrimary: false, isWhatsapp: false }])}>
              <Plus className="h-4 w-4 mr-1" /> {t('modules.salon.add_contact')}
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
                    <Label className="text-[10px] uppercase font-bold text-muted-foreground">{t('modules.salon.email_optional')}</Label>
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
                    <span className="text-xs font-medium">{t('modules.salon.primary')}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={c.isWhatsapp} onCheckedChange={(checked) => {
                      const newContacts = [...contacts];
                      newContacts[i].isWhatsapp = checked;
                      setContacts(newContacts);
                    }} />
                    <span className="text-xs font-medium">{t('modules.salon.whatsapp')}</span>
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
              {t('modules.salon.gallery')}
            </div>
            <span className="text-xs text-muted-foreground font-normal">{images.length} / 10 images</span>
          </div>
          <div className="p-6">
            <div className="mb-6 rounded-xl border border-primary/20 bg-primary/5 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                <Sparkles className="h-4 w-4" /> {t('modules.salon.generate_ai_image')}
              </div>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={aiPrompt}
                  onChange={(event) => setAiPrompt(event.target.value)}
                  placeholder={t('modules.salon.ai_image_placeholder')}
                  disabled={isGenerating}
                />
                <Button type="button" onClick={() => void handleGenerateImage()} disabled={isGenerating || images.length >= 10}>
                  {isGenerating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {isGenerating ? t('modules.salon.generating') : t('modules.salon.generate')}
                </Button>
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{t('modules.salon.manual_image_notice')}</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {images.map((url, i) => (
                <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-border group shadow-sm">
                  <img src={resolveImageUrl(url)} alt={`Salon ${i}`} className="w-full h-full object-cover transition-transform group-hover:scale-110" />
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
                  <span className="text-[10px] mt-2 uppercase font-bold text-muted-foreground group-hover:text-primary">{t('modules.salon.add_image')}</span>
                  <input type="file" className="hidden" accept="image/*" onChange={handleImageUpload} disabled={uploading} />
                </label>
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="sticky bottom-0 left-0 right-0 p-4 bg-background/95 backdrop-blur-sm border-t border-border z-10 flex justify-end gap-4 mt-12 -mx-8">
          <div className="flex justify-end gap-4 max-w-7xl mx-auto w-full px-8">
            <Button type="button" variant="ghost" onClick={() => navigate('/salons')}>{t('modules.salon.cancel')}</Button>
            <Button type="submit" size="lg" disabled={saveMutation.isPending} className="min-w-[180px] shadow-lg shadow-primary/20">
              {saveMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
              {isEdit ? t('modules.category.save_changes') : t('modules.salon.create')}
            </Button>
          </div>
        </div>
      </form>
    </div>
  )
}
