import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ReceiptIndianRupee } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { gstService } from '@/services/gst.service'
import { useAuthStore } from '@/store/useAuthStore'
import type { GSTConfig, GSTRate } from '@/types/gst'

type SettingsForm = {
  businessName: string
  gstin: string
  businessAddress: string
  businessState: string
  stateCode: string
  pricingMode: 'INCLUSIVE' | 'EXCLUSIVE'
  isEnabled: boolean
  serviceRate: string
  productRate: string
}

const initialForm: SettingsForm = {
  businessName: '',
  gstin: '',
  businessAddress: '',
  businessState: '',
  stateCode: '',
  pricingMode: 'EXCLUSIVE',
  isEnabled: true,
  serviceRate: '5',
  productRate: '18',
}

const configForm = (config: GSTConfig, rates: GSTRate[]): SettingsForm => ({
  businessName: config.businessName ?? '',
  gstin: config.gstin ?? '',
  businessAddress: config.businessAddress ?? '',
  businessState: config.businessState ?? '',
  stateCode: config.stateCode ?? config.placeOfSupplyStateCode ?? '',
  pricingMode: config.pricingMode ?? 'EXCLUSIVE',
  isEnabled: config.isEnabled ?? config.isActive,
  serviceRate: String(rates.find((rate) => rate.category === 'SERVICE')?.gstRate ?? 5),
  productRate: String(rates.find((rate) => rate.category === 'PRODUCT')?.gstRate ?? 18),
})

export default function GSTConfiguration() {
  const salonId = useAuthStore((state) => state.user?.salonId)
  const { hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const queryClient = useQueryClient()
  const canManageSettings = hasPermission('gst.settings.manage')
  const canCreateRates = hasPermission('gst.create')
  const canEditRates = hasPermission('gst.edit')
  const canManageRates = canCreateRates || canEditRates
  const [form, setForm] = useState(initialForm)
  const [validationError, setValidationError] = useState('')

  const configQuery = useQuery({
    queryKey: ['gst-salon-config', salonId],
    queryFn: () => gstService.getSalonGSTConfig(salonId || ''),
    enabled: Boolean(salonId),
    retry: 1,
  })
  const ratesQuery = useQuery({
    queryKey: ['gst-salon-rates', salonId],
    queryFn: () => gstService.getGSTRates(salonId || ''),
    enabled: Boolean(salonId),
    retry: 1,
  })

  useEffect(() => {
    if (configQuery.data && ratesQuery.data) {
      setForm(configForm(configQuery.data, ratesQuery.data))
    }
  }, [configQuery.data, ratesQuery.data])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (canManageSettings) {
        await gstService.saveSalonGSTConfig(salonId || '', {
          businessName: form.businessName.trim() || null,
          gstin: form.gstin.trim().toUpperCase() || null,
          businessAddress: form.businessAddress.trim() || null,
          businessState: form.businessState.trim() || null,
          placeOfSupplyStateCode: form.stateCode.trim() || null,
          pricingMode: form.pricingMode,
          isEnabled: form.isEnabled,
        })
      }
      const currentRates = ratesQuery.data ?? []
      const updates = [
        {
          id: currentRates.find((rate) => rate.category === 'SERVICE')?.id,
          category: 'SERVICE',
          gstRate: Number(form.serviceRate),
        },
        {
          id: currentRates.find((rate) => rate.category === 'PRODUCT')?.id,
          category: 'PRODUCT',
          gstRate: Number(form.productRate),
        },
      ] as const
      await Promise.all(updates.flatMap((rate) => {
        const canSave = rate.id ? canEditRates : canCreateRates
        return canManageRates && canSave ? [gstService.saveGSTRate(salonId || '', rate)] : []
      }))
    },
    onSuccess: async () => {
      toast.success('GST configuration saved.')
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['gst-salon-config', salonId] }),
        queryClient.invalidateQueries({ queryKey: ['gst-salon-rates', salonId] }),
        queryClient.invalidateQueries({ queryKey: ['gst-config', salonId] }),
      ])
    },
    onError: () => toast.error('GST configuration could not be saved. Check your permissions and try again.'),
  })

  const update = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    setValidationError('')
  }

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (form.gstin && !/^\d{2}[A-Z0-9]{13}$/.test(form.gstin.trim().toUpperCase())) {
      setValidationError('Enter a valid 15-character GSTIN.')
      return
    }
    if (form.stateCode && !/^\d{2}$/.test(form.stateCode.trim())) {
      setValidationError('State code must contain two digits.')
      return
    }
    const rates = [form.serviceRate, form.productRate].map(Number)
    if (rates.some((rate) => !Number.isFinite(rate) || rate < 0 || rate > 100)) {
      setValidationError('GST rates must be between 0 and 100.')
      return
    }
    setValidationError('')
    saveMutation.mutate()
  }

  const loading = permissionsLoading || configQuery.isLoading || ratesQuery.isLoading
  const error = configQuery.isError || ratesQuery.isError

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 p-4 sm:p-8">
      <header className="flex items-start gap-3">
        <div className="rounded-xl bg-primary/10 p-3 text-primary"><ReceiptIndianRupee className="h-6 w-6" /></div>
        <div>
          <h1 className="text-2xl font-semibold">GST Configuration</h1>
          <p className="mt-1 text-sm text-muted-foreground">Manage salon tax status, business details, and service and retail-product rates.</p>
        </div>
      </header>

      {!salonId && <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">A salon is not selected for this account.</div>}
      {loading && <div role="status" className="rounded-lg border p-6 text-sm text-muted-foreground">Loading GST configuration…</div>}
      {error && (
        <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">
          GST configuration could not be loaded.
          <Button className="ml-3" size="sm" variant="outline" onClick={() => { void configQuery.refetch(); void ratesQuery.refetch() }}>Retry</Button>
        </div>
      )}

      {!loading && !error && configQuery.data && (
        <form className="space-y-6" onSubmit={submit}>
          <Card>
            <CardHeader>
              <CardTitle>GST status</CardTitle>
              <CardDescription>When disabled, newly generated invoices will not add GST. Existing invoices retain their saved tax values.</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-4">
              <Label htmlFor="gst-enabled" className="space-y-1">
                <span className="block">{form.isEnabled ? 'GST enabled' : 'GST disabled'}</span>
                <span className="block text-xs font-normal text-muted-foreground">This setting applies to new invoices.</span>
              </Label>
              <Switch id="gst-enabled" checked={form.isEnabled} disabled={!canManageSettings} onCheckedChange={(checked) => update('isEnabled', checked)} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Business information</CardTitle>
              <CardDescription>These details are saved with invoices and used to determine the configured place of supply.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="gst-business-name">Business name</Label>
                <Input id="gst-business-name" value={form.businessName} disabled={!canManageSettings} onChange={(event) => update('businessName', event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gst-number">GSTIN</Label>
                <Input id="gst-number" value={form.gstin} maxLength={15} disabled={!canManageSettings} onChange={(event) => update('gstin', event.target.value.toUpperCase())} placeholder="15-character GSTIN" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="gst-business-address">Business address</Label>
                <Textarea id="gst-business-address" value={form.businessAddress} disabled={!canManageSettings} onChange={(event) => update('businessAddress', event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gst-state">State</Label>
                <Input id="gst-state" value={form.businessState} disabled={!canManageSettings} onChange={(event) => update('businessState', event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gst-state-code">State code</Label>
                <Input id="gst-state-code" value={form.stateCode} maxLength={2} disabled={!canManageSettings} onChange={(event) => update('stateCode', event.target.value.replace(/\D/g, ''))} placeholder="e.g. 27" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>GST rates</CardTitle>
              <CardDescription>Rates are applied by invoice line category. Confirm classification and applicable rates before production use.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="gst-service-rate">Salon services (%)</Label>
                <Input id="gst-service-rate" type="number" min="0" max="100" step="0.01" value={form.serviceRate} disabled={ratesQuery.data?.some((rate) => rate.category === 'SERVICE') ? !canEditRates : !canCreateRates} onChange={(event) => update('serviceRate', event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="gst-product-rate">Retail products (%)</Label>
                <Input id="gst-product-rate" type="number" min="0" max="100" step="0.01" value={form.productRate} disabled={ratesQuery.data?.some((rate) => rate.category === 'PRODUCT') ? !canEditRates : !canCreateRates} onChange={(event) => update('productRate', event.target.value)} />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="gst-pricing-mode">Price treatment</Label>
                <select
                  id="gst-pricing-mode"
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={form.pricingMode}
                  disabled={!canManageSettings}
                  onChange={(event) => update('pricingMode', event.target.value as SettingsForm['pricingMode'])}
                >
                  <option value="EXCLUSIVE">Prices exclude GST</option>
                  <option value="INCLUSIVE">Prices include GST</option>
                </select>
              </div>
            </CardContent>
          </Card>

          {validationError && <p role="alert" className="text-sm text-destructive">{validationError}</p>}
          {!(canManageSettings || canManageRates) && <p role="status" className="text-sm text-muted-foreground">You have view-only access to these settings.</p>}
          {(canManageSettings || canManageRates) && (
            <div className="flex justify-end">
              <Button type="submit" disabled={saveMutation.isPending || (!canManageSettings && !canManageRates)}>
                {saveMutation.isPending ? 'Saving…' : 'Save configuration'}
              </Button>
            </div>
          )}
        </form>
      )}
    </main>
  )
}
