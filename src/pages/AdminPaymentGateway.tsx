import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, CreditCard, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useAuthStore } from '@/store/useAuthStore'
import { usePermissionContext } from '@/components/PermissionGuard'
import { paymentGatewayService, paymentGatewayError } from '@/services/payment-gateway.service'

type FormState = { keyId: string; environment: 'TEST' | 'LIVE'; enabled: boolean; keySecret: string; webhookSecret: string }
const emptyForm: FormState = { keyId: '', environment: 'TEST', enabled: true, keySecret: '', webhookSecret: '' }

export default function AdminPaymentGateway() {
  const user = useAuthStore((state) => state.user)
  const location = useLocation()
  const queryClient = useQueryClient()
  const { hasPermission } = usePermissionContext()
  const isVendor = user?.roles?.includes('VENDOR') && !user.roles.includes('ADMIN')
  const scope = isVendor ? 'vendor' : 'admin'
  const [form, setForm] = useState<FormState>(emptyForm)
  const [showKeySecret, setShowKeySecret] = useState(false)
  const [showWebhookSecret, setShowWebhookSecret] = useState(false)
  const [connectionTested, setConnectionTested] = useState(false)

  const configQuery = useQuery({
    queryKey: ['razorpay-config', scope],
    queryFn: () => paymentGatewayService.getConfig(scope),
    enabled: hasPermission('payment-gateway.view'),
  })

  useEffect(() => {
    if (!configQuery.data) return
    setForm((current) => ({ ...current, keyId: configQuery.data.keyId || '', environment: configQuery.data.environment || 'TEST', enabled: Boolean(configQuery.data.enabled), keySecret: '', webhookSecret: '' }))
    setConnectionTested(false)
  }, [configQuery.data])

  const saveMutation = useMutation({
    mutationFn: () => paymentGatewayService.updateConfig(scope, { keyId: form.keyId.trim(), environment: form.environment, enabled: form.enabled, ...(form.keySecret ? { keySecret: form.keySecret } : {}), ...(form.webhookSecret ? { webhookSecret: form.webhookSecret } : {}) }),
    onSuccess: async () => { setForm((current) => ({ ...current, keySecret: '', webhookSecret: '' })); setConnectionTested(false); await queryClient.invalidateQueries({ queryKey: ['razorpay-config', scope] }); toast.success('Razorpay configuration saved.') },
    onError: (error) => toast.error(paymentGatewayError(error)),
  })

  const testMutation = useMutation({
    mutationFn: () => paymentGatewayService.testConfig(scope, { keyId: form.keyId.trim(), environment: form.environment, ...(form.keySecret ? { keySecret: form.keySecret } : {}) }),
    onSuccess: () => { setConnectionTested(true); toast.success('Razorpay connection successful.') },
    onError: (error) => { setConnectionTested(false); toast.error(paymentGatewayError(error)) },
  })

  const canManage = hasPermission('payment-gateway.manage')
  const config = configQuery.data
  const update = (patch: Partial<FormState>) => {
    setConnectionTested(false)
    setForm((current) => ({ ...current, ...patch }))
  }
  const hasCredentials = Boolean(form.keyId.trim() && (form.keySecret.trim() || config?.keySecretConfigured))
  const canTest = canManage && !testMutation.isPending && hasCredentials
  const canSave = canManage && !saveMutation.isPending && hasCredentials

  if (configQuery.isLoading) return <div className="p-8 text-center text-muted-foreground">Loading Razorpay configuration...</div>
  if (configQuery.isError) return <div className="p-8 text-center text-destructive">{paymentGatewayError(configQuery.error)}</div>

  return <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
    <header><p className="text-sm font-medium text-primary">{isVendor ? 'Vendor Payment Gateway' : 'Payment Gateway'}</p><h1 className="mt-1 text-3xl font-bold">Razorpay Integration</h1><p className="mt-2 text-muted-foreground">{isVendor ? 'Configure your salon business Razorpay account.' : 'Configure the platform Razorpay account used to receive Vendor subscription payments.'}</p></header>
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5" />{config?.enabled && config.keyId ? 'Razorpay Connected' : 'Not Connected'}</CardTitle><CardDescription>Secrets are never returned to or persisted by the browser.</CardDescription></CardHeader><CardContent className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2"><div className="space-y-2"><Label>Environment</Label><select className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm" value={form.environment} disabled={!canManage} onChange={(event) => update({ environment: event.target.value as FormState['environment'] })}><option value="TEST">Test</option><option value="LIVE">Live</option></select></div><div className="flex items-center justify-between rounded-md border p-3"><div><Label>Enabled</Label><p className="text-xs text-muted-foreground">Allow this gateway to process payments.</p></div><Switch checked={form.enabled} disabled={!canManage} onCheckedChange={(enabled) => update({ enabled })} /></div></div>
      <div className="space-y-2"><Label htmlFor="razorpay-key-id">Razorpay Key ID</Label><Input id="razorpay-key-id" value={form.keyId} disabled={!canManage} onChange={(event) => update({ keyId: event.target.value })} placeholder="rzp_test_..." /></div>
      <SecretInput id="razorpay-key-secret" label="Razorpay Key Secret" configured={Boolean(config?.keySecretConfigured)} value={form.keySecret} visible={showKeySecret} disabled={!canManage} onToggle={() => setShowKeySecret((value) => !value)} onChange={(value) => update({ keySecret: value })} />
      <SecretInput id="razorpay-webhook-secret" label="Webhook Secret (Optional)" configured={Boolean(config?.webhookSecretConfigured)} value={form.webhookSecret} visible={showWebhookSecret} disabled={!canManage} onToggle={() => setShowWebhookSecret((value) => !value)} onChange={(value) => update({ webhookSecret: value })} />
      <p className="text-xs text-muted-foreground">Webhook configuration is optional and is not required to connect Razorpay or process payments.</p>
      <div className="flex flex-wrap gap-3"><Button variant="outline" disabled={!canTest} onClick={() => testMutation.mutate()}>{testMutation.isPending ? 'Testing...' : 'Test Connection'}</Button><Button disabled={!canSave} onClick={() => saveMutation.mutate()}>{saveMutation.isPending ? 'Saving...' : 'Save & Connect'}</Button></div>
      {connectionTested && <p className="text-sm font-medium text-green-600">Razorpay connection successful</p>}
      {config?.keyId && <div className="rounded-md border p-3 text-sm"><p>Status: <span className="font-medium">{config.enabled ? 'Connected' : 'Disabled'}</span></p><p>Key ID: <span className="font-mono">{config.keyId}</span></p><p>Webhook: {config.webhookSecretConfigured ? 'Configured' : 'Not configured (optional)'}</p></div>}
      {config?.webhookUrl && (
        <div className="space-y-3 rounded-md border p-3 text-sm">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0"><p className="text-muted-foreground">Webhook URL</p><p className="break-all font-mono text-xs">{config.webhookUrl}</p></div>
            <Button type="button" size="icon" variant="outline" aria-label="Copy webhook URL" onClick={async () => { await navigator.clipboard.writeText(config.webhookUrl || ''); toast.success('Webhook URL copied.') }}><Copy className="h-4 w-4" /></Button>
          </div>
          {!!config.webhookEvents?.length && <div><p className="text-muted-foreground">Enable these events in Razorpay</p><p>{config.webhookEvents.join(', ')}</p></div>}
        </div>
      )}
      <div className="flex items-center gap-2 text-sm text-muted-foreground"><LockKeyhole className="h-4 w-4" />Credentials are sent only to the authenticated backend.</div>
    </CardContent></Card>
    {location.pathname === '/admin/settings/payment-gateway' && <p className="text-xs text-muted-foreground">This legacy route is retained for compatibility.</p>}
  </div>
}

function SecretInput({ id, label, configured, value, visible, disabled, onToggle, onChange }: { id: string; label: string; configured: boolean; value: string; visible: boolean; disabled: boolean; onToggle: () => void; onChange: (value: string) => void }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{configured && !value && <p className="text-xs text-muted-foreground">Configured ✓</p>}<div className="relative"><Input id={id} type={visible ? 'text' : 'password'} value={value} disabled={disabled} placeholder={configured ? 'Leave blank to keep existing secret' : 'Enter secret'} onChange={(event) => onChange(event.target.value)} className="pr-10" />{!disabled && <button type="button" aria-label={visible ? `Hide ${label}` : `Show ${label}`} className="absolute right-2 top-2 text-muted-foreground" onClick={onToggle}>{visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>}</div></div>
}
