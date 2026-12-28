import { useMemo, useState } from 'react';
import { isValidPhoneNumber, parsePhoneNumber } from 'libphonenumber-js';
import { MessageCircle, Send, ExternalLink, LoaderCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { ReportExportFormat, ReportFilters, ReportRecord } from '@/services/reports.service';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reportTitle: string;
  filters: ReportFilters;
  summary: ReportRecord;
  supportedFormats: string[];
  metaConfigured: boolean;
  statusLoading: boolean;
  statusError: boolean;
  onDirectSend: (payload: {
    recipient: string;
    format: ReportExportFormat;
    filters: ReportFilters;
    includeSummary: boolean;
  }) => Promise<void>;
  onShareWeb: (format: ReportExportFormat, recipient: string, message: string) => Promise<void>;
};

const formatLabels: Record<ReportExportFormat, string> = { pdf: 'PDF', xlsx: 'Excel', csv: 'CSV' };
const internalIds = new Set([
  'userid', 'salonid', 'vendorid', 'staffid', 'staffroleid', 'customerid', 'branchid',
  'serviceid', 'productid', 'bookingid', 'invoiceid', 'categoryid',
]);
const isInternalKey = (key: string) => {
  const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return normalized === 'id'
    || internalIds.has(normalized)
    || key.endsWith('Id')
    || key.endsWith('_id')
    || /(?:createdby|updatedby)$/i.test(normalized);
};

function summaryValue(key: string, value: unknown) {
  if (typeof value === 'number' && /amount|revenue|collected|refund|expense|subtotal|discount|tax/i.test(key)) {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
  }
  if (value === null || value === undefined || typeof value === 'object') return '';
  return String(value);
}

function humanize(value: string) {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function ReportWhatsAppDialog({
  open,
  onOpenChange,
  reportTitle,
  filters,
  summary,
  supportedFormats,
  metaConfigured,
  statusLoading,
  statusError,
  onDirectSend,
  onShareWeb,
}: Props) {
  const [recipient, setRecipient] = useState('');
  const [format, setFormat] = useState<ReportExportFormat>('pdf');
  const [includeSummary, setIncludeSummary] = useState(true);
  const [sending, setSending] = useState(false);
  const formats = (['pdf', 'xlsx', 'csv'] as ReportExportFormat[]).filter((item) => supportedFormats.includes(item));
  const dateRange = useMemo(() => {
    if (filters.startDate && filters.endDate) return `${formatDate(filters.startDate)} to ${formatDate(filters.endDate)}`;
    if (filters.period) return humanize(String(filters.period));
    return 'all available dates';
  }, [filters.endDate, filters.period, filters.startDate]);
  const selectedFilters = Object.entries(filters).filter(([key, value]) =>
    value !== undefined && value !== '' && !['page', 'limit', 'sortBy', 'sortOrder', 'search'].includes(key) && !isInternalKey(key),
  );
  const selectedIds = Object.entries(filters).flatMap(([key, value]) => {
    if (!isInternalKey(key) || !value) return [];
    const name = key.replace(/Id$/i, '').replace(/_id$/i, '');
    return [`${humanize(name)}: selected`];
  });
  const selectedFilterLabels = [
    ...selectedFilters.map(([key, value]) => `${humanize(key)}: ${String(value)}`),
    ...selectedIds,
  ];
  const selectedFormat = formats.includes(format) ? format : formats[0] || 'pdf';
  const summaryLines = Object.entries(summary).flatMap(([key, value]) => {
    if (isInternalKey(key) || value === null || value === undefined || typeof value === 'object') return [];
    return [`${humanize(key)}: ${summaryValue(key, value)}`];
  });
  const validRecipient = isValidPhoneNumber(recipient.trim());

  const handleSend = async () => {
    if (!validRecipient) {
      toast.error('Enter a valid phone number with its country code, for example +919876543210.');
      return;
    }
    const phone = parsePhoneNumber(recipient.trim()).number;
    setSending(true);
    try {
      if (metaConfigured) {
        await onDirectSend({ recipient: phone, format: selectedFormat, filters, includeSummary });
      } else {
        const message = [
          `Hello, please find the attached ${reportTitle} for ${dateRange}.`,
          includeSummary && summaryLines.length ? ['', ...summaryLines].join('\n') : '',
          '',
          'Please find the detailed report attached.',
        ].filter(Boolean).join('\n');
        await onShareWeb(selectedFormat, phone, message);
      }
      onOpenChange(false);
    } catch {
      return;
    } finally {
      setSending(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !sending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Share {reportTitle}</DialogTitle>
          <DialogDescription>Generate the complete report using the selected filters, then share it securely.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <label className="block space-y-1 text-sm font-medium">
            Recipient mobile number
            <Input
              type="tel"
              autoComplete="tel"
              placeholder="+919876543210"
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              aria-invalid={Boolean(recipient) && !validRecipient}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            Report format
            <Select value={selectedFormat} onValueChange={(value) => setFormat(value as ReportExportFormat)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {formats.map((item) => <SelectItem key={item} value={item}>{formatLabels[item]}</SelectItem>)}
              </SelectContent>
            </Select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeSummary} onChange={(event) => setIncludeSummary(event.target.checked)} />
            Include report summary in the message
          </label>
          <div className="rounded-lg border bg-muted/30 p-3 text-xs">
            <p><span className="font-semibold">Period:</span> {dateRange}</p>
            {selectedFilterLabels.length > 0 && (
              <p className="mt-1">
                <span className="font-semibold">Filters:</span>{' '}
                {selectedFilterLabels.join(' · ')}
              </p>
            )}
            {includeSummary && summaryLines.length > 0 && (
              <div className="mt-2 space-y-1 border-t pt-2">
                {summaryLines.map((line) => <p key={line}>{line}</p>)}
              </div>
            )}
          </div>
          {statusLoading ? (
            <p className="text-sm text-muted-foreground">Checking WhatsApp sending configuration...</p>
          ) : metaConfigured ? (
            <p className="text-sm text-emerald-700">Meta WhatsApp is configured. The backend will submit the report directly.</p>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm">
              <p className="font-medium">WhatsApp Web sharing is available.</p>
              <p className="mt-1 text-muted-foreground">
                {statusError
                  ? 'Direct sending could not be verified, so this report will use WhatsApp Web.'
                  : 'Meta WhatsApp direct sending is not configured. The report will be downloaded and WhatsApp Web opened; attach the downloaded file manually before sending.'}
              </p>
            </div>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" disabled={sending} onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="button" disabled={sending || statusLoading || !formats.length} onClick={() => void handleSend()}>
              {sending ? <LoaderCircle className="animate-spin" /> : metaConfigured ? <Send /> : <MessageCircle />}
              {sending ? 'Preparing report...' : metaConfigured ? 'Send Report Directly' : 'Download & Open WhatsApp Web'}
            </Button>
          </div>
          {!metaConfigured && !statusLoading && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground"><ExternalLink className="h-3 w-3" />WhatsApp Web does not automatically attach files from your device.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
