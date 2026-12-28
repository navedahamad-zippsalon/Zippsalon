import { useMemo, useState } from 'react'
import { Loader2, Plus, Trash2, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { feedService } from '@/services/feed.service'
import { AdvertisementCard } from '@/components/advertisements/AdvertisementCard'
import type {
  Advertisement,
  AdvertisementActionType,
  AdvertisementAudience,
  AdvertisementDurationUnit,
  AdvertisementMediaType,
  AdvertisementPayload,
  AdvertisementStatus,
  AdvertisementTargetType,
} from '@/services/advertisement.service'

const initialForm: AdvertisementPayload = {
  title: '',
  description: '',
  textContent: '',
  mediaType: 'IMAGE',
  mediaUrl: '',
  targetAudience: 'BOTH',
  targetType: 'ALL',
  pincodes: [],
  duration: 30,
  durationUnit: 'DAYS',
  actionButtonEnabled: false,
  actionButtonName: '',
  actionType: 'URL',
  actionUrl: '',
  status: 'ACTIVE',
  displayOrder: 0,
}

const toLocalDateTimeInput = (value?: string | null) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

const normalizeDurationUnit = (value?: string | null): AdvertisementDurationUnit => {
  const normalized = value?.toUpperCase()
  if (normalized === 'MONTH' || normalized === 'MONTHS') return 'MONTHS'
  if (normalized === 'YEAR' || normalized === 'YEARS') return 'YEARS'
  return 'DAYS'
}

const formatDate = (value: Date) => value.toLocaleDateString(undefined, {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
})

const estimateEndDate = (start: Date, duration: number, unit: AdvertisementDurationUnit) => {
  const end = new Date(start)
  if (unit === 'DAYS') end.setDate(end.getDate() + duration)
  if (unit === 'MONTHS' || unit === 'YEARS') {
    const dayOfMonth = end.getDate()
    if (unit === 'MONTHS') end.setMonth(end.getMonth() + duration, 1)
    else end.setFullYear(end.getFullYear() + duration, end.getMonth(), 1)
    const finalDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()
    end.setDate(Math.min(dayOfMonth, finalDay))
  }
  return end
}

const getInitialForm = (advertisement?: Advertisement): AdvertisementPayload => {
  if (!advertisement) return { ...initialForm, pincodes: [] }
  const pincodes = advertisement.pincodes?.length
    ? advertisement.pincodes
    : advertisement.targetPincodes || []
  return {
    title: advertisement.title,
    description: advertisement.description || '',
    textContent: advertisement.textContent || '',
    mediaType: advertisement.mediaType,
    mediaUrl: advertisement.mediaUrl || '',
    targetAudience: advertisement.targetAudience,
    targetType: advertisement.targetType === 'PINCODE' ? 'PINCODE' : 'ALL',
    pincodes: [...pincodes],
    duration: advertisement.duration ?? undefined,
    durationUnit: normalizeDurationUnit(advertisement.durationUnit),
    actionButtonEnabled: Boolean(advertisement.actionButtonEnabled),
    actionButtonName: advertisement.actionButtonName || '',
    actionType: advertisement.actionType || 'URL',
    actionUrl: advertisement.actionUrl || '',
    startAt: toLocalDateTimeInput(advertisement.startAt),
    endAt: toLocalDateTimeInput(advertisement.endAt),
    status: advertisement.status,
    displayOrder: advertisement.displayOrder,
  }
}

export function AdvertisementForm({
  advertisement,
  submitting = false,
  onSubmit,
  onCancel,
}: {
  advertisement?: Advertisement
  submitting?: boolean
  onSubmit: (payload: AdvertisementPayload) => void
  onCancel: () => void
}) {
  const [form, setForm] = useState<AdvertisementPayload>(() => getInitialForm(advertisement))
  const [uploading, setUploading] = useState(false)
  const [noSchedule, setNoSchedule] = useState(() => !advertisement?.startAt && !advertisement?.endAt)
  const [error, setError] = useState('')
  const [pincodeInput, setPincodeInput] = useState('')
  const [pincodeError, setPincodeError] = useState('')

  const update = <K extends keyof AdvertisementPayload>(key: K, value: AdvertisementPayload[K]) => {
    setForm(current => ({ ...current, [key]: value }))
  }

  const upload = async (file?: File) => {
    if (!file) return
    const valid = form.mediaType === 'IMAGE' ? file.type.startsWith('image/') : file.type.startsWith('video/')
    if (!valid) {
      toast.error(`Select a valid ${form.mediaType.toLowerCase()} file.`)
      return
    }
    if (file.size > 50 * 1024 * 1024) {
      toast.error('Media must be smaller than 50 MB.')
      return
    }
    setUploading(true)
    try {
      const media = await feedService.uploadMedia(file)
      update('mediaUrl', media.url)
      toast.success('Media uploaded successfully.')
    } catch (uploadError) {
      toast.error(uploadError instanceof Error ? uploadError.message : 'Media upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const addPincode = () => {
    const pincode = pincodeInput.trim()
    if (!/^\d{6}$/.test(pincode)) {
      setPincodeError('Please enter a valid 6-digit Indian pincode.')
      return
    }
    if (form.pincodes?.includes(pincode)) {
      setPincodeError('This pincode has already been added.')
      return
    }
    update('pincodes', [...(form.pincodes || []), pincode])
    setPincodeInput('')
    setPincodeError('')
  }

  const removePincode = (pincode: string) => {
    update('pincodes', (form.pincodes || []).filter(value => value !== pincode))
  }

  const previewDates = useMemo(() => {
    const start = form.startAt ? new Date(form.startAt) : new Date()
    if (Number.isNaN(start.getTime()) || !Number.isInteger(Number(form.duration)) || Number(form.duration) < 1) return null
    const end = form.endAt ? new Date(form.endAt) : estimateEndDate(start, Number(form.duration), form.durationUnit || 'DAYS')
    if (Number.isNaN(end.getTime())) return null
    return { start, end }
  }, [form.duration, form.durationUnit, form.endAt, form.startAt])

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    setError('')
    if (!form.title.trim()) {
      setError('Title is required.')
      return
    }
    if (form.mediaType === 'TEXT' && !form.textContent?.trim()) {
      setError('Text content is required for text advertisements.')
      return
    }
    if (form.mediaType !== 'TEXT' && !form.mediaUrl) {
      setError(`Upload ${form.mediaType.toLowerCase()} media before saving.`)
      return
    }
    if (form.targetType === 'PINCODE') {
      if (!form.pincodes?.length) {
        setError('Add at least one pincode for selected-pincode targeting.')
        return
      }
      if (form.pincodes.some(pincode => !/^\d{6}$/.test(pincode))) {
        setError('Please enter a valid 6-digit Indian pincode.')
        return
      }
    }
    if (!Number.isInteger(Number(form.duration)) || Number(form.duration) < 1) {
      setError('Duration must be a whole number greater than 0.')
      return
    }
    if (!form.durationUnit || !['DAYS', 'MONTHS', 'YEARS'].includes(form.durationUnit)) {
      setError('Select a valid duration unit.')
      return
    }
    if (form.actionButtonEnabled && (!form.actionButtonName?.trim() || !form.actionUrl?.trim())) {
      setError('Button name and action URL are required when the action button is enabled.')
      return
    }

    const start = noSchedule ? undefined : form.startAt
    const end = noSchedule ? undefined : form.endAt
    if (start && end && new Date(end) < new Date(start)) {
      setError('End date/time cannot be earlier than start date/time.')
      return
    }
    onSubmit({
      ...form,
      title: form.title.trim(),
      description: form.description?.trim(),
      textContent: form.textContent?.trim(),
      mediaUrl: form.mediaType === 'TEXT' ? undefined : form.mediaUrl,
      targetType: form.targetType || 'ALL',
      pincodes: form.targetType === 'PINCODE' ? form.pincodes : [],
      duration: Number(form.duration),
      startAt: start || undefined,
      endAt: end || undefined,
      actionButtonName: form.actionButtonEnabled ? form.actionButtonName?.trim() : undefined,
      actionUrl: form.actionButtonEnabled ? form.actionUrl?.trim() : undefined,
      actionType: form.actionButtonEnabled ? form.actionType : undefined,
    })
  }

  const preview: Advertisement = {
    id: advertisement?.id || 'preview',
    createdAt: advertisement?.createdAt || new Date().toISOString(),
    ...form,
    status: form.status as AdvertisementStatus,
    mediaType: form.mediaType as AdvertisementMediaType,
    targetAudience: form.targetAudience as AdvertisementAudience,
    actionType: form.actionType as AdvertisementActionType,
    displayOrder: Number(form.displayOrder),
  }

  return (
    <form onSubmit={submit} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="min-w-0 space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="advertisement-title">Advertisement title *</Label>
            <Input id="advertisement-title" value={form.title} onChange={event => update('title', event.target.value)} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="advertisement-description">Description</Label>
            <Textarea id="advertisement-description" rows={3} value={form.description} onChange={event => update('description', event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="advertisement-media-type">Media type *</Label>
            <Select value={form.mediaType} onValueChange={value => update('mediaType', value as AdvertisementMediaType)}>
              <SelectTrigger id="advertisement-media-type"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="IMAGE">Image</SelectItem>
                <SelectItem value="VIDEO">Video</SelectItem>
                <SelectItem value="TEXT">Text</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="advertisement-audience">Target audience *</Label>
            <Select value={form.targetAudience} onValueChange={value => update('targetAudience', value as AdvertisementAudience)}>
              <SelectTrigger id="advertisement-audience"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="CUSTOMER">Customer</SelectItem>
                <SelectItem value="VENDOR">Vendor</SelectItem>
                <SelectItem value="BOTH">Both</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {form.targetAudience === 'CUSTOMER' ? 'Shown to customers.' : form.targetAudience === 'VENDOR' ? 'Shown to vendors.' : 'Shown to customers and vendors.'}
            </p>
          </div>
        </div>

        <section className="space-y-4 rounded-lg border p-4">
          <div>
            <h2 className="font-semibold">Advertisement targeting</h2>
            <p className="mt-1 text-sm text-muted-foreground">Where do you want to show this advertisement?</p>
          </div>
          <div className="flex flex-wrap gap-4">
            {([
              ['ALL', 'All Locations'],
              ['PINCODE', 'Selected Pincodes'],
            ] as const).map(([type, label]) => (
              <label key={type} className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="advertisement-target-type"
                  value={type}
                  checked={(form.targetType || 'ALL') === type}
                  onChange={() => {
                    update('targetType', type as AdvertisementTargetType)
                    if (type === 'ALL') {
                      update('pincodes', [])
                      setPincodeInput('')
                      setPincodeError('')
                    }
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          {form.targetType === 'PINCODE' && (
            <div className="space-y-3">
              <Label htmlFor="advertisement-pincode">Select Pincodes *</Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="advertisement-pincode"
                  inputMode="numeric"
                  maxLength={6}
                  placeholder="Enter 6-digit pincode"
                  value={pincodeInput}
                  aria-describedby={pincodeError ? 'advertisement-pincode-error' : undefined}
                  onChange={event => {
                    setPincodeInput(event.target.value.replace(/\D/g, '').slice(0, 6))
                    if (pincodeError) setPincodeError('')
                  }}
                  onKeyDown={event => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      addPincode()
                    }
                  }}
                />
                <Button type="button" variant="outline" className="shrink-0" onClick={addPincode}>
                  <Plus className="mr-2 h-4 w-4" />Add
                </Button>
              </div>
              {pincodeError && <p id="advertisement-pincode-error" role="alert" className="text-sm text-destructive">{pincodeError}</p>}
              <div className="flex flex-wrap gap-2" aria-label="Selected pincodes">
                {(form.pincodes || []).map(pincode => (
                  <span key={pincode} className="inline-flex items-center gap-1 rounded-full border bg-muted px-3 py-1 text-sm">
                    {pincode}
                    <button
                      type="button"
                      aria-label={`Remove pincode ${pincode}`}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                      onClick={() => removePincode(pincode)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="space-y-4 rounded-lg border p-4">
          <div>
            <h2 className="font-semibold">Advertisement duration</h2>
            <p className="mt-1 text-sm text-muted-foreground">The server-returned end date is authoritative after saving.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="advertisement-duration">Duration *</Label>
              <Input
                id="advertisement-duration"
                type="number"
                min={1}
                step={1}
                value={form.duration ?? ''}
                onChange={event => update('duration', event.target.value === '' ? undefined : Number(event.target.value))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="advertisement-duration-unit">Unit *</Label>
              <Select value={form.durationUnit || 'DAYS'} onValueChange={value => update('durationUnit', value as AdvertisementDurationUnit)}>
                <SelectTrigger id="advertisement-duration-unit"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="DAYS">Days</SelectItem>
                  <SelectItem value="MONTHS">Months</SelectItem>
                  <SelectItem value="YEARS">Years</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {previewDates && (
            <p className="text-sm text-muted-foreground">
              Estimated schedule: {formatDate(previewDates.start)} – {formatDate(previewDates.end)}
            </p>
          )}
        </section>

        {form.mediaType === 'TEXT' ? (
          <div className="space-y-2">
            <Label htmlFor="advertisement-text">Text content *</Label>
            <Textarea id="advertisement-text" rows={5} value={form.textContent} onChange={event => update('textContent', event.target.value)} />
          </div>
        ) : (
          <div className="space-y-2">
            <Label htmlFor="advertisement-media">{form.mediaType === 'IMAGE' ? 'Image' : 'Video'} upload *</Label>
            <div className="flex items-center gap-3">
              <Input id="advertisement-media" type="file" accept={form.mediaType === 'IMAGE' ? 'image/*' : 'video/*'} disabled={uploading} onChange={event => { void upload(event.target.files?.[0]); event.currentTarget.value = '' }} />
              <Upload className="h-4 w-4 shrink-0 text-muted-foreground" />
            </div>
            {uploading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Uploading media...</p>}
          </div>
        )}

        <section className="space-y-3 rounded-lg border p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <Label htmlFor="advertisement-action-enabled">Enable action button</Label>
              <p className="text-xs text-muted-foreground">Optional call to action for this advertisement.</p>
            </div>
            <Switch id="advertisement-action-enabled" checked={form.actionButtonEnabled} onCheckedChange={value => update('actionButtonEnabled', value)} />
          </div>
          {form.actionButtonEnabled && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2"><Label htmlFor="advertisement-action-name">Button name *</Label><Input id="advertisement-action-name" value={form.actionButtonName} onChange={event => update('actionButtonName', event.target.value)} placeholder="Book Now" /></div>
              <div className="space-y-2">
                <Label htmlFor="advertisement-action-type">Action type *</Label>
                <Select value={form.actionType || 'URL'} onValueChange={value => update('actionType', value as AdvertisementActionType)}>
                  <SelectTrigger id="advertisement-action-type"><SelectValue /></SelectTrigger>
                  <SelectContent>{(['URL', 'DEEP_LINK', 'SERVICE', 'SALON', 'BOOKING'] as AdvertisementActionType[]).map(type => <SelectItem key={type} value={type}>{type.replace('_', ' ')}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2"><Label htmlFor="advertisement-action-url">Action URL *</Label><Input id="advertisement-action-url" value={form.actionUrl} onChange={event => update('actionUrl', event.target.value)} placeholder="/salons" /></div>
            </div>
          )}
        </section>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2"><Label htmlFor="advertisement-start-date">Start date/time</Label><Input id="advertisement-start-date" type="datetime-local" disabled={noSchedule} value={form.startAt || ''} onChange={event => update('startAt', event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="advertisement-end-date">End date/time (optional override)</Label><Input id="advertisement-end-date" type="datetime-local" disabled={noSchedule} value={form.endAt || ''} onChange={event => update('endAt', event.target.value)} /></div>
        </div>
        <div className="flex flex-wrap items-center gap-6">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={noSchedule} onChange={event => { setNoSchedule(event.target.checked); if (event.target.checked) { update('startAt', undefined); update('endAt', undefined) } }} />
            No schedule / immediately active
          </label>
          <div className="flex items-center gap-2">
            <Label htmlFor="advertisement-status">Status</Label>
            <Select value={form.status} onValueChange={value => update('status', value as AdvertisementStatus)}>
              <SelectTrigger id="advertisement-status" className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>{(['DRAFT', 'ACTIVE', 'INACTIVE', 'SCHEDULED', 'EXPIRED'] as AdvertisementStatus[]).map(status => <SelectItem key={status} value={status}>{status.charAt(0) + status.slice(1).toLowerCase()}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="advertisement-order">Display order</Label>
            <Input id="advertisement-order" className="w-24" type="number" min={0} value={form.displayOrder} onChange={event => update('displayOrder', Number(event.target.value))} />
          </div>
        </div>
        {error && <p role="alert" className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="submit" disabled={submitting || uploading}>
            {(submitting || uploading) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {submitting ? (advertisement ? 'Updating advertisement...' : 'Creating advertisement...') : advertisement ? 'Update advertisement' : 'Create advertisement'}
          </Button>
        </div>
      </div>
      <aside className="min-w-0">
        <p className="mb-2 text-sm font-medium">Live preview</p>
        <AdvertisementCard advertisement={preview} />
        {form.targetType === 'PINCODE' && <p className="mt-3 break-words text-sm text-muted-foreground">Selected pincodes: {(form.pincodes || []).join(', ') || 'None selected'}</p>}
        {previewDates && <p className="mt-1 text-sm text-muted-foreground">Duration: {form.duration} {form.durationUnit?.toLowerCase()}</p>}
      </aside>
    </form>
  )
}
