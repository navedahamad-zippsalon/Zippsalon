import { useEffect, useState } from 'react';
import { Loader2, Mail, PlugZap, Power, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { usePermissionContext } from '@/components/PermissionGuard';
import { useAuthStore } from '@/store/useAuthStore';
import { smtpConfigurationApi, type SmtpConfigPayload, type SmtpConfigView } from '@/services/communication-settings.service';

const empty: SmtpConfigPayload = { provider: 'SMTP', host: '', port: 587, username: '', password: '', security: 'tls', fromEmail: '', fromName: '', enabled: true };
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const safeError = (error: unknown) => {
  if (typeof error === 'object' && error && 'response' in error) {
    const response = (error as { response?: { data?: { code?: string; message?: string } }}).response;
    if (response?.data?.code === 'SMTP_CONFIGURATION_NOT_FOUND') return 'SMTP configuration is disabled or not configured. Enable it before testing.';
    if (response?.data?.message) return response.data.message;
  }
  return 'Unable to complete the request. Please try again.';
};

export default function SmtpConfiguration() {
  const { hasAnyPermission } = usePermissionContext();
  const salonId = useAuthStore((state) => state.user?.salonId);
  const scope = salonId ? { salonId } : undefined;
  const canCreate = hasAnyPermission(['settings.smtp.create']);
  const canUpdate = hasAnyPermission(['settings.smtp.update']);
  const canDelete = hasAnyPermission(['settings.smtp.delete']);
  const canTest = hasAnyPermission(['settings.smtp.test']);
  const [form, setForm] = useState<SmtpConfigPayload>(empty);
  const [config, setConfig] = useState<SmtpConfigView | null>(null);
  const [configured, setConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const editable = configured ? canUpdate : canCreate;

  const load = async () => {
    setLoading(true);
    try {
      const data = await smtpConfigurationApi.getSmtpConfiguration(scope);
      const exists = Boolean(data && (data.id || data.passwordConfigured || data.hasPassword || data.host || data.fromEmail));
      setConfig(data);
      setConfigured(exists);
      setForm(data ? { ...empty, ...data, port: Number(data.port), password: '' } : empty);
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status !== 404) toast.error(safeError(error));
      setConfig(null);
      setConfigured(false);
      setForm(empty);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [salonId]);

  const updateField = <K extends keyof SmtpConfigPayload>(key: K, value: SmtpConfigPayload[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: '' }));
  };

  const run = async (name: string, call: () => Promise<unknown>, message: string) => {
    setBusy(name);
    try {
      await call();
      toast.success(message);
      await load();
    } catch (error) {
      toast.error(safeError(error));
    } finally {
      setBusy('');
    }
  };

  const save = () => {
    const port = Number(form.port);
    const next: Record<string, string> = {};
    if (!form.host.trim()) next.host = 'SMTP host is required.';
    if (!Number.isInteger(port) || port < 1 || port > 65535) next.port = 'Enter a valid SMTP port.';
    if (!form.username?.trim()) next.username = 'Username/email is required.';
    if (!emailPattern.test(form.fromEmail.trim())) next.fromEmail = 'Enter a valid from email.';
    if (!form.fromName.trim()) next.fromName = 'From name is required.';
    if (!configured && !form.password?.trim()) next.password = 'Password is required when creating SMTP configuration.';
    if (port === 465 && form.security !== 'ssl') next.security = 'Port 465 requires SSL.';
    setErrors(next);
    if (Object.keys(next).length) return;

    const payload: SmtpConfigPayload = {
      ...form,
      host: form.host.trim(),
      port,
      username: form.username?.trim(),
      fromEmail: form.fromEmail.trim(),
      fromName: form.fromName.trim(),
      password: form.password?.trim() || undefined,
    };
    void run('save', () => configured
      ? smtpConfigurationApi.updateSmtpConfiguration(payload, scope)
      : smtpConfigurationApi.createSmtpConfiguration(payload, scope),
    configured ? 'SMTP configuration updated successfully.' : 'SMTP configuration saved successfully.');
  };

  if (loading) return <main className="p-4 md:p-8 text-muted-foreground"><Loader2 className="mr-2 inline animate-spin" />Loading SMTP configuration...</main>;
  const status = !configured ? 'Not Configured' : !config?.enabled ? 'Disabled' : config.verified ? 'Verified' : 'Configured';

  return <main className="p-4 md:p-8">
    <div className="mb-6 flex flex-wrap justify-between gap-3"><div><h1 className="text-3xl font-bold">SMTP Configuration</h1><p className="mt-1 text-muted-foreground">Email OTP uses this salon-scoped configuration.</p></div><span className="h-fit rounded-full border px-3 py-1 text-sm font-medium">{status}</span></div>
    <Card className="max-w-4xl"><CardHeader><CardTitle>Email delivery</CardTitle><CardDescription>{configured ? 'Password configured. Leave blank to keep the existing password.' : 'SMTP configuration has not been configured.'}</CardDescription></CardHeader>
      <CardContent className="space-y-6">
        <fieldset disabled={!editable || Boolean(busy)} className="grid gap-4 md:grid-cols-2">
          <Field label="SMTP Host" value={form.host} onChange={(event) => updateField('host', event.target.value)} error={errors.host} />
          <Field label="SMTP Port" type="number" value={String(form.port)} onChange={(event) => updateField('port', Number(event.target.value))} error={errors.port} />
          <Field label="Username / Email" value={form.username || ''} onChange={(event) => updateField('username', event.target.value)} error={errors.username} />
          <Field label="Password" type="password" value={form.password || ''} placeholder={configured ? 'Leave blank to keep existing password' : ''} autoComplete="new-password" onChange={(event) => updateField('password', event.target.value)} error={errors.password} />
          <Field label="From Email" type="email" value={form.fromEmail} onChange={(event) => updateField('fromEmail', event.target.value)} error={errors.fromEmail} />
          <Field label="From Name" value={form.fromName} onChange={(event) => updateField('fromName', event.target.value)} error={errors.fromName} />
          <div className="space-y-2"><Label>Encryption</Label><Select value={form.security} onValueChange={(value: SmtpConfigPayload['security']) => updateField('security', value)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">None</SelectItem><SelectItem value="ssl">SSL/TLS</SelectItem><SelectItem value="tls">TLS</SelectItem><SelectItem value="starttls">STARTTLS</SelectItem></SelectContent></Select><p className="min-h-4 text-xs text-destructive">{errors.security}</p></div>
          <div className="flex items-center justify-between rounded-lg border p-3"><Label>Active</Label><Switch checked={form.enabled} onCheckedChange={(value) => updateField('enabled', value)} /></div>
        </fieldset>
        <div className="rounded-lg border bg-muted/30 p-4 text-sm"><p className="font-medium">Configuration status</p><p className="mt-1 text-muted-foreground">Active: {config?.enabled ? 'Yes' : 'No'} · Verified: {config?.verified ? 'Yes' : 'No'} · Last tested: {config?.lastTested || 'Not tested'} · Last test status: {config?.lastTestStatus || 'Not tested'}</p></div>
        <div className="flex flex-wrap gap-2">
          {editable && <Button disabled={Boolean(busy)} onClick={save}><Save className="mr-2 h-4 w-4" />{busy === 'save' ? 'Saving...' : configured ? 'Update SMTP Configuration' : 'Save SMTP Configuration'}</Button>}
          {configured && canUpdate && <Button variant="outline" disabled={Boolean(busy)} onClick={() => void run('toggle', () => smtpConfigurationApi.toggleSmtpConfiguration(!config?.enabled, scope), config?.enabled ? 'SMTP disabled.' : 'SMTP enabled.')}><Power className="mr-2 h-4 w-4" />{config?.enabled ? 'Disable' : 'Enable'}</Button>}
          {configured && canTest && <Button variant="outline" disabled={Boolean(busy)} onClick={() => {
            if (!config?.enabled) {
              toast.error('SMTP configuration is disabled. Enable it before testing.');
              return;
            }
            void run('test', () => smtpConfigurationApi.testSmtpConfiguration(scope), 'SMTP connection successful.');
          }}><PlugZap className="mr-2 h-4 w-4" />{busy === 'test' ? 'Testing...' : 'Test Connection'}</Button>}
          {configured && canDelete && <Button variant="destructive" disabled={Boolean(busy)} onClick={() => { if (window.confirm('Are you sure you want to delete this SMTP configuration?')) void run('delete', () => smtpConfigurationApi.deleteSmtpConfiguration(scope), 'SMTP configuration deleted.'); }}><Trash2 className="mr-2 h-4 w-4" />Delete SMTP Configuration</Button>}
        </div>
        {configured && canTest && <div className="grid gap-3 rounded-lg border p-4 md:grid-cols-[1fr_auto]"><div><Label>Test Email Address</Label><Input className="mt-2" type="email" value={testEmail} onChange={(event) => setTestEmail(event.target.value)} placeholder="recipient@example.com" /></div><Button className="self-end" variant="outline" disabled={Boolean(busy)} onClick={() => {
          if (!config?.enabled) {
            toast.error('SMTP configuration is disabled. Enable it before sending a test email.');
            return;
          }
          emailPattern.test(testEmail.trim()) ? void run('email', () => smtpConfigurationApi.sendTestEmail(testEmail.trim(), scope), 'Test email sent successfully.') : toast.error('Enter a valid test email address.');
        }}><Mail className="mr-2 h-4 w-4" />{busy === 'email' ? 'Sending...' : 'Send Test Email'}</Button></div>}
      </CardContent>
    </Card>
  </main>;
}

function Field({ label, error, ...props }: { label: string; error?: string } & React.ComponentProps<typeof Input>) {
  return <div className="space-y-2"><Label>{label}</Label><Input {...props} /><p className="min-h-4 text-xs text-destructive">{error}</p></div>;
}
