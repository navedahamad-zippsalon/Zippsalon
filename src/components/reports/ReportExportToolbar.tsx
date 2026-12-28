import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, LoaderCircle, MessageCircle, Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReportExportFormat } from '@/services/reports.service';

type Props = {
  onExport: (format: ReportExportFormat) => Promise<void>;
  supportedFormats: string[];
  canExport: boolean;
  onWhatsApp: () => void;
  busy?: boolean;
};

const formats: Array<{ value: ReportExportFormat; label: string; icon: typeof FileText }> = [
  { value: 'csv', label: 'CSV', icon: FileText },
  { value: 'xlsx', label: 'Excel', icon: FileSpreadsheet },
  { value: 'pdf', label: 'PDF', icon: FileText },
];

export default function ReportExportToolbar({ onExport, supportedFormats, canExport, onWhatsApp, busy = false }: Props) {
  const [exporting, setExporting] = useState<ReportExportFormat | null>(null);
  const availableFormats = formats.filter(({ value }) => supportedFormats.includes(value));

  const exportFile = async (format: ReportExportFormat) => {
    if (exporting) return;
    setExporting(format);
    try {
      await onExport(format);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      {canExport && availableFormats.map(({ value, label, icon: Icon }) => (
        <Button
          key={value}
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void exportFile(value)}
          disabled={Boolean(exporting) || busy}
          aria-label={`Download report as ${label}`}
        >
          {exporting === value
            ? <LoaderCircle className="animate-spin" />
            : exporting
              ? <Download />
              : <Icon />}
          Download {label}
        </Button>
      ))}
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => window.print()}>
        <Printer />
        Print
      </Button>
      {canExport && (
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onWhatsApp}>
          <MessageCircle />
          WhatsApp
        </Button>
      )}
    </div>
  );
}
