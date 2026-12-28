import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AlertCircle,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  ClipboardList,
  Package,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { usePermissionContext } from '@/components/PermissionGuard';
import SearchableSelect from '@/components/filters/SearchableSelect';
import ReportExportToolbar from '@/components/reports/ReportExportToolbar';
import ReportWhatsAppDialog from '@/components/reports/ReportWhatsAppDialog';
import {
  reportsService,
  type AvailableReport,
  type ReportExportFormat,
  type ReportFilterKey,
  type ReportFilters,
  type ReportOption,
  type ReportRecord,
  type ReportType,
  type ReportColumn,
} from '@/services/reports.service';
import { useAuthStore } from '@/store/useAuthStore';

const filterKeys: ReportFilterKey[] = [
  'vendorId', 'salonId', 'branchId', 'startDate', 'endDate', 'period',
  'staffId', 'customerId', 'serviceId', 'productId', 'categoryId', 'search',
  'status', 'bookingStatus', 'attendanceStatus', 'paymentStatus', 'transactionStatus',
  'paymentMethod', 'bookingSource', 'designation', 'page', 'limit', 'sortBy', 'sortOrder',
];

const periods: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: 'yesterday', label: 'Yesterday' },
  { value: 'thisWeek', label: 'This week' },
  { value: 'lastWeek', label: 'Last week' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'last7days', label: 'Last 7 days' },
  { value: 'last30days', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range' },
];

const reportDescriptions: Record<string, string> = {
  dashboard: 'Track performance across the business modules available to your account.',
  staff: 'Review staff records and activity for the selected period.',
  attendance: 'Review attendance records and status for the selected period.',
  'staff-performance': 'Compare staff bookings and revenue using the current filters.',
  services: 'Review service activity, bookings and revenue.',
  inventory: 'Review stock, valuation and product status.',
  'inventory-low-stock': 'Products at or below their configured reorder level.',
  'inventory-out-of-stock': 'Products with no available stock.',
  'inventory-stock-movement': 'Review recorded stock movements.',
  bookings: 'Review booking activity and status.',
  customers: 'Review customer records and activity.',
  'customers-summary': 'Review customer totals and summary metrics.',
  billing: 'Review invoices, collections and payment status.',
  revenue: 'Review revenue and payment method summaries.',
  expenses: 'Review recorded business expenses.',
  branches: 'Compare performance across branches.',
  coupons: 'Review coupon usage and discounts.',
  payments: 'Review recorded payment transactions.',
  subscriptions: 'Review subscription records.',
};

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const quantityFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const internalReportIds = new Set([
  'userid', 'salonid', 'vendorid', 'staffid', 'staffroleid', 'customerid', 'branchid',
  'serviceid', 'productid', 'bookingid', 'invoiceid', 'categoryid',
]);

const cleanFilters = (filters: ReportFilters): ReportFilters => Object.fromEntries(
  Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ''),
) as ReportFilters;

const serializeFilters = (filters: ReportFilters) => JSON.stringify(cleanFilters(filters));

function readFilters(params: URLSearchParams): ReportFilters {
  const filters: Record<string, string | number> = {};
  filterKeys.forEach((key) => {
    const value = params.get(key);
    if (!value) return;
    if (key === 'page' || key === 'limit') {
      const number = Number(value);
      if (Number.isInteger(number) && number > 0) filters[key] = number;
      return;
    }
    if (key === 'period' && value === 'all') return;
    filters[key] = value;
  });
  return filters as ReportFilters;
}

const getList = (value: unknown): ReportRecord[] => Array.isArray(value)
  ? value.filter((item): item is ReportRecord => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
  : [];

const valueAt = (record: ReportRecord | undefined, ...keys: string[]) => {
  for (const key of keys) {
    if (record?.[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
};

const toRecord = (value: unknown): ReportRecord | undefined =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as ReportRecord : undefined;

const formatNumber = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? quantityFormat.format(number) : '—';
};

const formatMoney = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) ? currency.format(number) : '—';
};

const formatReportDate = (value: string) => {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]))
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

const isInternalReportField = (key: string) => {
  const normalized = key.replace(/[^a-z0-9]/gi, '').toLowerCase();
  return normalized === 'id'
    || internalReportIds.has(normalized)
    || key.endsWith('Id')
    || key.endsWith('_id')
    || /(?:createdby|updatedby)$/i.test(normalized);
};

function optionId(item: ReportOption) {
  if (typeof item === 'string') return item;
  return String(item.id ?? item.value ?? item.code ?? item.salonId ?? item.branchId ?? '');
}

function optionLabel(item: ReportOption) {
  if (typeof item === 'string') return /^[\da-f]{8}-[\da-f-]{27,}$/i.test(item) || /^\d+$/.test(item) ? 'Unnamed option' : item;
  return String(
    item.name
    ?? item.label
    ?? item.title
    ?? item.email
    ?? (`${item.firstName ?? ''} ${item.lastName ?? ''}`.trim() || 'Unnamed option'),
  );
}

function getReportTypeFromPath(pathname: string): ReportType | undefined {
  const suffix = pathname.replace(/^\/reports-analytics\/?/, '').replace(/\/+$/, '');
  if (!suffix) return undefined;
  try {
    return decodeURIComponent(suffix).replace(/\//g, '-');
  } catch {
    return suffix.replace(/\//g, '-');
  }
}

const reportRoute = (key: string) => `/reports-analytics/${encodeURIComponent(key)}`;

function groupAvailableReports(reports: AvailableReport[]) {
  const grouped = new Map<string, AvailableReport[]>();
  reports.forEach((report) => {
    const category = report.category?.trim() || 'Additional';
    grouped.set(category, [...(grouped.get(category) || []), report]);
  });
  return [...grouped.entries()].map(([label, items]) => ({ label, reports: items }));
}

function getApiErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Unable to complete the report request.';
  const record = error as {
    message?: string;
    response?: { status?: number; data?: unknown };
  };
  const data = record.response?.data;
  if (data && typeof data === 'object' && !(data instanceof Blob)) {
    const body = data as { message?: unknown; error?: unknown; errors?: Array<{ message?: unknown }> };
    const validation = body.errors?.map((item) => String(item.message ?? '')).filter(Boolean).join(' ');
    if (validation) return validation;
    if (typeof body.message === 'string') return body.message;
    if (typeof body.error === 'string') return body.error;
  }
  if (record.response?.status === 401) return 'Your session expired. Sign in again to continue.';
  if (record.response?.status === 403) return 'You do not have permission to access this report.';
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  return 'Unable to complete the report request.';
}

async function getExportErrorMessage(error: unknown): Promise<string> {
  const responseData = (error as { response?: { data?: unknown } })?.response?.data;
  if (responseData instanceof Blob) {
    const responseText = await responseData.text();
    if (responseText) {
      try {
        const body = JSON.parse(responseText) as { message?: unknown; error?: unknown };
        if (typeof body.message === 'string') return body.message;
        if (typeof body.error === 'string') return body.error;
      } catch {
        return getApiErrorMessage(error);
      }
    }
  }
  return getApiErrorMessage(error);
}

export default function ReportsAnalytics() {
  const location = useLocation();
  const navigate = useNavigate();
  const { hasPermission, isAdmin, isLoading: permissionsLoading, refreshPermissions } = usePermissionContext();
  const userId = useAuthStore((state) => state.user?.id);
  const [urlParams, setUrlParams] = useSearchParams();
  const [draftState, setDraftState] = useState(() => ({ url: location.search, filters: readFilters(urlParams) }));
  if (draftState.url !== location.search) {
    setDraftState({ url: location.search, filters: readFilters(urlParams) });
  }
  const draft = draftState.filters;
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [whatsAppOpen, setWhatsAppOpen] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);
  const setDraft = (updater: ReportFilters | ((current: ReportFilters) => ReportFilters)) => {
    setDraftState((current) => ({
      url: location.search,
      filters: typeof updater === 'function' ? updater(current.filters) : updater,
    }));
  };

  const requestedType = getReportTypeFromPath(location.pathname);
  const appliedFilters = readFilters(urlParams);
  const apiFilters = cleanFilters({
    ...appliedFilters,
    page: appliedFilters.page || 1,
    limit: appliedFilters.limit || 20,
  });
  const appliedKey = serializeFilters(apiFilters);
  const discoveryFilters = cleanFilters({
    ...appliedFilters,
    page: undefined,
    limit: undefined,
    sortBy: undefined,
    sortOrder: undefined,
  });
  const discoveryKey = serializeFilters(discoveryFilters);
  const filterScope = cleanFilters({
    vendorId: draft.vendorId,
    salonId: draft.salonId,
    branchId: draft.branchId,
  });
  const filterScopeKey = serializeFilters(filterScope);

  const availableQuery = useQuery({
    queryKey: ['reports-available', userId, discoveryKey],
    queryFn: ({ signal }) => reportsService.getAvailableReports(discoveryFilters, signal),
    enabled: !permissionsLoading,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });
  const availableReports = useMemo(
    () => (availableQuery.data || []).filter((report) => report.available),
    [availableQuery.data],
  );
  const reportGroups = useMemo(() => groupAvailableReports(availableReports), [availableReports]);
  const groups = reportGroups;
  const availableTypes = useMemo(() => new Set(availableReports.map((report) => report.key)), [availableReports]);
  const defaultReport = availableReports.find((report) => report.key === 'dashboard') || availableReports[0];
  const activeType = requestedType && availableTypes.has(requestedType)
    ? requestedType
    : defaultReport?.key;
  const activeReport = availableReports.find((report) => report.key === activeType);

  const filtersQuery = useQuery({
    queryKey: ['reports-filters', userId, filterScopeKey],
    queryFn: ({ signal }) => reportsService.getFilters(filterScope, signal),
    enabled: Boolean(activeReport) && !permissionsLoading,
    staleTime: 5 * 60 * 1000,
  });
  const reportQuery = useQuery({
    queryKey: ['report-data', userId, activeReport?.key, activeReport?.path, appliedKey],
    queryFn: async ({ signal }) => {
      if (!activeReport) throw new Error('No report is selected.');
      const [report, reportSummary] = await Promise.all([
        reportsService.getReport(activeReport.key, activeReport.path, apiFilters, signal),
        reportsService.getReportSummary(
          activeReport.key,
          activeReport.path,
          cleanFilters({ ...apiFilters, page: undefined, limit: undefined }),
          signal,
        ),
      ]);
      const summary = toRecord(reportSummary.summary) || toRecord(reportSummary.kpis) || reportSummary;
      return { ...report, summary };
    },
    enabled: Boolean(activeReport),
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
  });
  const whatsappStatusQuery = useQuery({
    queryKey: ['reports-whatsapp-status', userId],
    queryFn: ({ signal }) => reportsService.getWhatsAppStatus(signal),
    enabled: Boolean(activeReport && (hasPermission('reports.export') || isAdmin)),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const search = draft.search?.trim() || '';
    if (search === (appliedFilters.search || '')) return undefined;
    const timeout = window.setTimeout(() => {
      const next = new URLSearchParams(urlParams);
      if (search) next.set('search', search);
      else next.delete('search');
      next.set('page', '1');
      setUrlParams(next);
    }, 350);
    return () => window.clearTimeout(timeout);
  }, [appliedFilters.search, draft.search, setUrlParams, urlParams]);

  useEffect(() => {
    if (!availableQuery.isSuccess) return;
    if (!requestedType || !availableTypes.has(requestedType)) {
      if (defaultReport) {
        navigate(defaultReport.key === 'dashboard' ? '/reports-analytics' : reportRoute(defaultReport.key), { replace: true });
      }
    }
  }, [availableQuery.isSuccess, availableTypes, defaultReport, navigate, requestedType]);

  const updateFilter = (key: ReportFilterKey, value?: string) => {
    setDraft((current) => {
      const next = { ...current, [key]: value || undefined, page: undefined };
      if (key === 'period') {
        next.startDate = value === 'custom' ? current.startDate : undefined;
        next.endDate = value === 'custom' ? current.endDate : undefined;
      }
      if (key === 'startDate' || key === 'endDate') next.period = 'custom';
      if (key === 'vendorId') {
        next.salonId = undefined;
        next.branchId = undefined;
      }
      if (key === 'salonId') next.branchId = undefined;
      return next;
    });
  };

  const applyFilters = () => {
    if (draft.period === 'custom' && (!draft.startDate || !draft.endDate)) {
      toast.error('Choose both a start date and an end date for a custom range.');
      return;
    }
    if (draft.period === 'custom' && draft.startDate && draft.endDate && draft.startDate > draft.endDate) {
      toast.error('The start date must be on or before the end date.');
      return;
    }
    const next = new URLSearchParams();
    Object.entries(cleanFilters({ ...draft, page: 1 })).forEach(([key, value]) => {
      next.set(key, String(value));
    });
    setUrlParams(next);
    setMobileFiltersOpen(false);
  };

  const resetFilters = () => {
    setDraft({});
    setUrlParams({});
    setMobileFiltersOpen(false);
  };

  const downloadReport = async (format: ReportExportFormat) => {
    if (!activeReport) throw new Error('No report is selected.');
    const exportFilters = cleanFilters({ ...appliedFilters, page: undefined, limit: undefined });
    const response = await reportsService.exportReport(activeReport.key, activeReport.path, format, exportFilters);
    const blobUrl = URL.createObjectURL(response.data);
    const disposition = String(response.headers['content-disposition'] || '');
    const filenameMatch = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
    const responseFilename = filenameMatch?.[1] || filenameMatch?.[2];
    const extension = format === 'xlsx' ? 'xlsx' : format;
    const filename = (responseFilename
      ? decodeURIComponent(responseFilename)
      : `Zippsalon_${activeReport.key.replace(/-/g, '_')}_${new Date().toISOString().slice(0, 10)}.${extension}`)
      .replace(/[\\/:*?"<>|]/g, '_');
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return filename;
  };

  const exportReport = async (format: ReportExportFormat) => {
    if (!activeReport || exportingReport) return;
    setExportingReport(true);
    const toastId = toast.loading('Generating report...');
    try {
      toast.loading('Preparing download...', { id: toastId });
      const filename = await downloadReport(format);
      toast.success(`${filename} is ready to download.`, { id: toastId });
    } catch (error) {
      toast.error(await getExportErrorMessage(error), { id: toastId });
    } finally {
      setExportingReport(false);
    }
  };
  const sendReportToWhatsApp = async (payload: {
    recipient: string;
    format: ReportExportFormat;
    filters: ReportFilters;
    includeSummary: boolean;
  }) => {
    if (!activeReport || exportingReport) return;
    setExportingReport(true);
    const toastId = toast.loading('Sending report...');
    try {
      const response = await reportsService.sendReportWhatsApp(activeReport.key, activeReport.path, payload);
      if (response.success === false || response.status === 'failed' || response.status === 'error') {
        throw new Error(String(response.message || response.error || 'The report could not be submitted to WhatsApp.'));
      }
      toast.success('Report submitted to WhatsApp successfully.', { id: toastId });
    } catch (error) {
      toast.error(getApiErrorMessage(error), { id: toastId });
      throw error;
    } finally {
      setExportingReport(false);
    }
  };
  const shareOnWhatsAppWeb = async (format: ReportExportFormat, recipient: string, message: string) => {
    if (exportingReport) return;
    const whatsappWindow = window.open('about:blank', '_blank');
    setExportingReport(true);
    const toastId = toast.loading('Generating report...');
    try {
      toast.loading('Preparing download...', { id: toastId });
      await downloadReport(format);
      if (whatsappWindow) {
        whatsappWindow.location.href = `https://web.whatsapp.com/send?phone=${encodeURIComponent(recipient.replace(/\D/g, ''))}&text=${encodeURIComponent(message)}`;
      } else {
        toast.info('Open WhatsApp Web, select the recipient, and attach the downloaded report.', { id: toastId });
        return;
      }
      toast.success('Report downloaded. Attach it in WhatsApp Web and send the message.', { id: toastId });
    } catch (error) {
      whatsappWindow?.close();
      toast.error(await getExportErrorMessage(error), { id: toastId });
      throw error;
    } finally {
      setExportingReport(false);
    }
  };

  const reportError = reportQuery.error ? getApiErrorMessage(reportQuery.error) : '';
  const availableError = availableQuery.error ? getApiErrorMessage(availableQuery.error) : '';
  const canExport = (hasPermission('reports.export') || isAdmin) && Boolean(activeReport?.exportFormats.length);
  const whatsappDetails = toRecord(whatsappStatusQuery.data?.whatsapp)
    || toRecord(whatsappStatusQuery.data?.meta)
    || whatsappStatusQuery.data;
  const metaConfigured = whatsappDetails?.configured === true
    || whatsappDetails?.isConfigured === true
    || whatsappDetails?.metaConfigured === true;
  const currentPagination = toRecord(toRecord(reportQuery.data)?.pagination);
  const reportTotal = Number(currentPagination?.total ?? currentPagination?.totalRecords ?? currentPagination?.totalCount ?? activeReport?.recordCount ?? 0);
  const selectedDateRange = appliedFilters.startDate && appliedFilters.endDate
    ? `${formatReportDate(appliedFilters.startDate)} – ${formatReportDate(appliedFilters.endDate)}`
    : appliedFilters.period
      ? String(appliedFilters.period).replace(/([a-z])([A-Z])/g, '$1 $2')
      : 'All available dates';
  const filterOptions = filtersQuery.data;
  const filtersElement = (
    <FilterPanel
      reportType={activeType}
      report={activeReport}
      draft={draft}
      options={filterOptions}
      loading={filtersQuery.isLoading}
      filterError={filtersQuery.isError}
      onChange={updateFilter}
      onApply={applyFilters}
      onClear={resetFilters}
    />
  );

  return (
    <div className="space-y-5 p-4 md:p-6 print:p-0">
      <header className="flex flex-col justify-between gap-4 md:flex-row md:items-start">
        <div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <BarChart3 className="h-4 w-4" />
            Reports &amp; Analytics
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">
            {activeReport?.title || 'Reports & Analytics'}
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {activeReport?.description || (activeType ? reportDescriptions[activeType] : 'Reports available to your account.')}
          </p>
          {activeReport && (
            <p className="mt-2 text-xs text-muted-foreground">
              {activeReport.dataAvailable
                ? `${quantityFormat.format(activeReport.recordCount)} records available`
                : 'No records available for the selected filters'}
              {activeReport.category ? ` · ${activeReport.category}` : ''}
            </p>
          )}
          {activeReport?.exportFormats.length ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Exports: {activeReport.exportFormats.filter((format) => ['csv', 'xlsx', 'pdf'].includes(format)).map((format) => format === 'xlsx' ? 'Excel' : format.toUpperCase()).join(' · ')}
            </p>
          ) : null}
          {activeReport && (
            <p className="mt-1 text-xs text-muted-foreground">
              Date range: {selectedDateRange}
              {' · '}Last updated: {reportQuery.dataUpdatedAt ? new Date(reportQuery.dataUpdatedAt).toLocaleString() : 'Not loaded'}
              {' · '}{Number.isFinite(reportTotal) ? quantityFormat.format(reportTotal) : '—'} total records
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button
            type="button"
            variant="outline"
            onClick={() => void reportQuery.refetch()}
            disabled={!activeReport || reportQuery.isFetching}
          >
            <RefreshCw className={reportQuery.isFetching ? 'animate-spin' : ''} />
            Refresh
          </Button>
          {activeReport && (
            <ReportExportToolbar
              onExport={exportReport}
              supportedFormats={activeReport.exportFormats}
              canExport={canExport}
              busy={exportingReport}
              onWhatsApp={() => setWhatsAppOpen(true)}
            />
          )}
        </div>
      </header>
      {activeReport && (
        <ReportWhatsAppDialog
          open={whatsAppOpen}
          onOpenChange={setWhatsAppOpen}
          reportTitle={activeReport.title}
          filters={cleanFilters({ ...appliedFilters, page: undefined, limit: undefined })}
          summary={toRecord(reportQuery.data?.summary) || {}}
          supportedFormats={activeReport.exportFormats}
          metaConfigured={metaConfigured}
          statusLoading={whatsappStatusQuery.isPending}
          statusError={whatsappStatusQuery.isError}
          onDirectSend={sendReportToWhatsApp}
          onShareWeb={shareOnWhatsAppWeb}
        />
      )}

      {groups.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1 lg:hidden print:hidden" aria-label="Report navigation">
          {groups.flatMap((group) => group.reports).map((report) => (
            <Button
              key={report.key}
              type="button"
              size="sm"
              variant={activeType === report.key ? 'default' : 'outline'}
              className="shrink-0"
              onClick={() => navigate(report.key === 'dashboard' ? '/reports-analytics' : reportRoute(report.key))}
            >
              {report.title}
              <span className="rounded-full bg-background/20 px-1.5 text-xs">{report.recordCount}</span>
            </Button>
          ))}
        </div>
      )}

      <div className={groups.length ? 'grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]' : ''}>
        {groups.length > 0 && (
          <aside className="hidden space-y-5 lg:block print:hidden" aria-label="Report categories">
            {groups.map((group) => (
              <section key={group.label}>
                <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h2>
                <nav className="space-y-1">
                  {group.reports.map((report) => (
                    <button
                      key={report.key}
                      type="button"
                      aria-current={activeType === report.key ? 'page' : undefined}
                      className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors ${
                        activeType === report.key
                          ? 'bg-primary text-primary-foreground'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      }`}
                      onClick={() => navigate(report.key === 'dashboard' ? '/reports-analytics' : reportRoute(report.key))}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate">{report.title}</span>
                        <span className="flex shrink-0 items-center gap-2 text-xs">
                          <span title={report.dataAvailable ? 'Data available' : 'No matching data'}>
                            {report.dataAvailable ? '●' : '○'}
                          </span>
                          <span>{quantityFormat.format(report.recordCount)}</span>
                        </span>
                      </span>
                    </button>
                  ))}
                </nav>
              </section>
            ))}
          </aside>
        )}

        <main className="min-w-0 space-y-5">
          {activeType && (
            <>
              <div className="flex items-center gap-2 md:hidden print:hidden">
                <Button type="button" variant="outline" onClick={() => setMobileFiltersOpen(true)}>
                  <CalendarDays />
                  Filters
                </Button>
              </div>
              <section className="hidden rounded-xl border bg-card p-4 shadow-sm md:block print:hidden">
                {filtersElement}
              </section>
              <Dialog open={mobileFiltersOpen} onOpenChange={setMobileFiltersOpen}>
                <DialogContent className="max-h-[90vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>Report filters</DialogTitle>
                    <DialogDescription>Choose your report scope and apply the filters.</DialogDescription>
                  </DialogHeader>
                  {filtersElement}
                </DialogContent>
              </Dialog>
            </>
          )}

          {availableQuery.isPending && <ReportSkeleton />}
          {availableQuery.isError && (
            <ErrorState message={availableError} retry={() => void availableQuery.refetch()} />
          )}
          {availableQuery.isSuccess && !availableReports.length && (
            <EmptyState
              title="No reports are available"
              message="No reports are enabled for this account and location. Update report permissions or module access, then refresh."
              action={() => void refreshPermissions()}
              actionLabel="Refresh access"
            />
          )}
          {activeReport && reportQuery.isPending && <ReportSkeleton />}
          {activeReport && reportQuery.isError && (
            <ErrorState message={reportError} retry={() => void reportQuery.refetch()} />
          )}
          {activeReport && reportQuery.isSuccess && (
            activeReport.key === 'dashboard'
              ? <DashboardReport
                  data={reportQuery.data}
                  availableReports={availableReports}
                  filters={appliedFilters}
                  authorizedTypes={availableTypes}
                  onNavigate={(type) => navigate(reportRoute(type))}
                />
              : <DetailReport
                  type={activeReport.key}
                  label={activeReport.title}
                  metadata={activeReport}
                  data={reportQuery.data}
                  page={apiFilters.page || 1}
                  limit={apiFilters.limit || 20}
                  onResetFilters={resetFilters}
                  sortBy={appliedFilters.sortBy}
                  sortOrder={appliedFilters.sortOrder}
                  onSort={(key) => {
                    const next = new URLSearchParams(urlParams);
                    next.set('sortBy', key);
                    next.set('sortOrder', appliedFilters.sortBy === key && appliedFilters.sortOrder !== 'asc' ? 'asc' : 'desc');
                    next.set('page', '1');
                    setUrlParams(next);
                  }}
                  onPageChange={(page) => {
                    const next = new URLSearchParams(urlParams);
                    next.set('page', String(page));
                    setUrlParams(next);
                  }}
                  onPageSizeChange={(limit) => {
                    const next = new URLSearchParams(urlParams);
                    next.set('limit', String(limit));
                    next.set('page', '1');
                    setUrlParams(next);
                  }}
                />
          )}
        </main>
      </div>
    </div>
  );
}

function FilterPanel({
  reportType,
  report,
  draft,
  options,
  loading,
  filterError,
  onChange,
  onApply,
  onClear,
}: {
  reportType?: ReportType;
  report?: AvailableReport;
  draft: ReportFilters;
  options?: { vendors: ReportOption[]; salons: ReportOption[]; branches: ReportOption[] };
  loading: boolean;
  filterError: boolean;
  onChange: (key: ReportFilterKey, value?: string) => void;
  onApply: () => void;
  onClear: () => void;
}) {
  const typeFilters: Partial<Record<ReportType, ReportFilterKey[]>> = {
    staff: ['staffId', 'designation', 'status'],
    attendance: ['staffId', 'attendanceStatus'],
    'staff-performance': ['staffId'],
    services: ['serviceId', 'staffId', 'status'],
    inventory: ['productId', 'categoryId', 'status'],
    'inventory-low-stock': ['productId', 'categoryId'],
    'inventory-out-of-stock': ['productId', 'categoryId'],
    'inventory-stock-movement': ['productId', 'categoryId', 'status'],
    bookings: ['staffId', 'customerId', 'bookingStatus', 'bookingSource'],
    customers: ['customerId', 'status'],
    'customers-summary': ['customerId', 'status'],
    billing: ['staffId', 'customerId', 'paymentMethod', 'paymentStatus'],
    revenue: ['paymentMethod', 'paymentStatus'],
    expenses: ['categoryId', 'paymentMethod', 'status', 'sortBy', 'sortOrder'],
    coupons: ['status'],
    payments: ['customerId', 'paymentMethod', 'transactionStatus'],
    subscriptions: ['vendorId', 'status'],
  };
  const advancedKeys = [...new Set([
    ...(typeFilters[reportType || ''] || []),
    ...(report?.filters || []).map((field) => field.key),
  ])];
  const showCustomRange = draft.period === 'custom';
  const filterLabels: Partial<Record<ReportFilterKey, string>> = {
    staffId: 'Staff',
    customerId: 'Customer',
    serviceId: 'Service',
    productId: 'Product',
    categoryId: 'Category',
    designation: 'Designation',
    status: 'Status',
    bookingStatus: 'Booking status',
    attendanceStatus: 'Attendance status',
    paymentStatus: 'Payment status',
    transactionStatus: 'Transaction status',
    paymentMethod: 'Payment method',
    bookingSource: 'Booking source',
    sortBy: 'Sort field (expenses)',
    sortOrder: 'Sort direction',
  };
  const locationFields: Array<{ key: 'vendorId' | 'salonId' | 'branchId'; items: ReportOption[] }> = [
    ...(options?.vendors?.length ? [{ key: 'vendorId' as const, items: options.vendors }] : []),
    ...(options?.salons?.length ? [{ key: 'salonId' as const, items: options.salons }] : []),
    ...(options?.branches?.length ? [{ key: 'branchId' as const, items: options.branches }] : []),
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <label className="text-xs font-medium text-muted-foreground">
          Search report
          <div className="relative mt-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" value={draft.search || ''} onChange={(event) => onChange('search', event.target.value || undefined)} placeholder="Search records..." />
          </div>
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Date range
          <Select
            value={draft.period || 'all'}
            onValueChange={(value) => onChange('period', value === 'all' ? undefined : value)}
          >
            <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
            <SelectContent>
              {periods.map((period) => <SelectItem key={period.value} value={period.value}>{period.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </label>
        {locationFields.map(({ key, items }) => (
          <SearchableSelect
            key={key}
            label={key === 'vendorId' ? 'Vendor' : key === 'salonId' ? 'Salon' : 'Branch'}
            value={draft[key]}
            valueLabel={draft[key] ? optionLabel(items.find((item) => optionId(item) === draft[key]) || draft[key] as string) : undefined}
            options={items.map((item) => ({ id: optionId(item), name: optionLabel(item) }))}
            queryKey={['report-filter', key]}
            loading={loading}
            disabled={loading}
            onChange={(value) => onChange(key, value || undefined)}
            allLabel={`All ${key === 'salonId' ? 'salons' : key === 'branchId' ? 'branches' : 'vendors'}`}
            placeholder={`Search ${key.replace('Id', '').toLowerCase()}...`}
          />
        ))}
        {showCustomRange && (
          <>
            <DateField label="Start date" value={draft.startDate} onChange={(value) => onChange('startDate', value)} />
            <DateField label="End date" value={draft.endDate} onChange={(value) => onChange('endDate', value)} />
          </>
        )}
      </div>

      {advancedKeys.length > 0 && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">More filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {advancedKeys.map((key) => (
              <label key={key} className="text-xs font-medium text-muted-foreground">
                {report?.filters?.find((field) => field.key === key)?.label || filterLabels[key] || key}
                {report?.filters?.find((field) => field.key === key)?.options?.length ? (
                  <Select
                    value={String(draft[key] ?? '') || '__all__'}
                    onValueChange={(value) => onChange(key, value === '__all__' ? undefined : value)}
                  >
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__all__">All</SelectItem>
                      {report.filters.find((field) => field.key === key)?.options?.map((option) => (
                        <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : key === 'sortOrder' ? (
                  <Select value={draft.sortOrder || 'desc'} onValueChange={(value) => onChange('sortOrder', value)}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="desc">Newest first</SelectItem>
                      <SelectItem value="asc">Oldest first</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    className="mt-1"
                    value={String(draft[key] ?? '')}
                    onChange={(event) => onChange(key, event.target.value || undefined)}
                    placeholder={key === 'sortBy' ? 'expenseDate, amount, createdAt, category' : filterLabels[key] || key}
                  />
                )}
              </label>
            ))}
          </div>
        </details>
      )}

      {filterError && <p className="text-sm text-destructive">Unable to load location filters. Other report filters remain available.</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={onApply}>Apply filters</Button>
        <Button type="button" variant="ghost" onClick={onClear}>Reset filters</Button>
      </div>
    </div>
  );
}

function DateField({ label, value, onChange }: { label: string; value?: string; onChange: (value?: string) => void }) {
  return (
    <label className="text-xs font-medium text-muted-foreground">
      {label}
      <Input className="mt-1" type="date" value={value || ''} onChange={(event) => onChange(event.target.value || undefined)} />
    </label>
  );
}

function DashboardReport({
  data,
  availableReports,
  filters,
  authorizedTypes,
  onNavigate,
}: {
  data: ReportRecord;
  availableReports: AvailableReport[];
  filters: ReportFilters;
  authorizedTypes: Set<ReportType>;
  onNavigate: (type: ReportType) => void;
}) {
  const kpis = toRecord(data.kpis);
  const inventory = toRecord(data.inventorySummary) || toRecord(data.inventory);
  const dashboardSummary = toRecord(data.dashboardSummary);
  const today = toRecord(dashboardSummary?.today);
  const month = toRecord(dashboardSummary?.month);
  const revenue = toRecord(data.revenueAnalytics);
  const bookingsReport = availableReports.find((report) => report.key === 'bookings');
  const yesterdayFilters = cleanFilters({
    ...filters,
    period: 'yesterday',
    startDate: undefined,
    endDate: undefined,
    page: 1,
    limit: 1,
  });
  const yesterdayQuery = useQuery({
    queryKey: ['report-dashboard-yesterday-bookings', bookingsReport?.path, serializeFilters(yesterdayFilters)],
    queryFn: ({ signal }) => reportsService.getReportSummary('bookings', bookingsReport?.path, yesterdayFilters, signal),
    enabled: Boolean(bookingsReport && authorizedTypes.has('bookings')),
    staleTime: 30 * 1000,
  });
  const yesterdaySummary = toRecord(yesterdayQuery.data?.summary);
  const countForReport = (key: string) => availableReports.find((report) => report.key === key)?.recordCount;
  const metrics: Array<{
    label: string;
    value: unknown;
    report: ReportType;
    icon: typeof Users;
    format: 'number' | 'money';
    color: string;
    detail: string;
  }> = [
    { label: 'Total customers', value: countForReport('customers'), report: 'customers', icon: Users, format: 'number', color: 'text-blue-600 bg-blue-500/10', detail: 'Customers in the selected salon, branch and period.' },
    { label: 'Total staff', value: countForReport('staff'), report: 'staff', icon: Users, format: 'number', color: 'text-fuchsia-600 bg-fuchsia-500/10', detail: 'Staff records in the authorized business scope.' },
    { label: 'Total bookings', value: countForReport('bookings'), report: 'bookings', icon: ClipboardList, format: 'number', color: 'text-violet-600 bg-violet-500/10', detail: 'Bookings matching the selected report filters.' },
    { label: "Today's bookings", value: valueAt(kpis, 'todayAppointments') ?? valueAt(today, 'appointmentCount'), report: 'bookings', icon: CalendarDays, format: 'number', color: 'text-indigo-600 bg-indigo-500/10', detail: 'Bookings scheduled for today.' },
    { label: "Yesterday's bookings", value: valueAt(yesterdaySummary, 'totalBookings', 'total', 'bookings'), report: 'bookings', icon: CalendarDays, format: 'number', color: 'text-indigo-600 bg-indigo-500/10', detail: 'Bookings scheduled for yesterday.' },
    { label: 'Total services', value: countForReport('services'), report: 'services', icon: BarChart3, format: 'number', color: 'text-cyan-600 bg-cyan-500/10', detail: 'Services available in the selected scope.' },
    { label: 'Inventory products', value: countForReport('inventory'), report: 'inventory', icon: Package, format: 'number', color: 'text-orange-600 bg-orange-500/10', detail: 'Products represented in inventory records.' },
    { label: 'Low stock', value: countForReport('inventory-low-stock'), report: 'inventory-low-stock', icon: Package, format: 'number', color: 'text-orange-600 bg-orange-500/10', detail: 'Products at or below their configured minimum.' },
    { label: 'Out of stock', value: countForReport('inventory-out-of-stock'), report: 'inventory-out-of-stock', icon: Package, format: 'number', color: 'text-red-600 bg-red-500/10', detail: 'Products with no available stock.' },
    { label: "Today's revenue", value: valueAt(kpis, 'todayRevenue') ?? valueAt(today, 'cashCollected'), report: 'revenue', icon: CircleDollarSign, format: 'money', color: 'text-emerald-600 bg-emerald-500/10', detail: 'Payments successfully received today.' },
    { label: 'Monthly revenue', value: valueAt(kpis, 'monthlyRevenue') ?? valueAt(month, 'salesAmount'), report: 'revenue', icon: CircleDollarSign, format: 'money', color: 'text-emerald-600 bg-emerald-500/10', detail: 'Payments successfully received this month.' },
    { label: 'Pending payments', value: valueAt(kpis, 'pendingPayments') ?? valueAt(revenue, 'pending'), report: 'billing', icon: CircleDollarSign, format: 'money', color: 'text-amber-600 bg-amber-500/10', detail: 'Amount still outstanding on the selected scope.' },
  ];
  const visibleMetrics = metrics.filter(({ report, value }) =>
    authorizedTypes.has(report) && value !== undefined && Number.isFinite(Number(value)),
  );
  const serviceRows = getList(valueAt(data, 'serviceRevenue', 'revenueByService', 'topServices'));
  const staffRows = getList(valueAt(data, 'topStaff', 'topPerformers', 'staffPerformance'));
  const bookingRows = getList(valueAt(data, 'recentBookings'));
  const branchRows = getList(valueAt(data, 'branchPerformance'));
  const attendanceRecord = toRecord(data.attendance);
  const attendanceRows = attendanceRecord
    ? Object.entries(attendanceRecord).flatMap(([label, value]) => typeof value === 'number' ? [{ label, value }] : [])
    : [];
  const inventoryTotal = Number(valueAt(inventory, 'totalProducts'));
  const lowStock = Number(valueAt(inventory, 'lowStock'));
  const outOfStock = Number(valueAt(inventory, 'outOfStock'));
  const inventoryRows = [inventoryTotal, lowStock, outOfStock].every(Number.isFinite)
    ? [
      { label: 'Available', value: Math.max(0, inventoryTotal - lowStock - outOfStock) },
      { label: 'Low stock', value: lowStock },
      { label: 'Out of stock', value: outOfStock },
    ]
    : [];
  const customerTrend = getList(valueAt(data, 'customerTrend', 'customerGrowthTrend', 'customerGrowth'));
  const availableTrends: Array<{ title: string; rows: ReportRecord[]; type: ReportType; money?: boolean }> = [
    { title: 'Revenue trend', rows: getList(valueAt(data, 'revenueTrend')), type: 'revenue', money: true },
    { title: 'Booking trend', rows: getList(valueAt(data, 'bookingTrend')), type: 'bookings' },
    { title: 'Expense trend', rows: getList(valueAt(data, 'expenseTrend')), type: 'expenses', money: true },
    { title: 'Customer growth', rows: customerTrend, type: 'customers' },
    { title: 'Staff attendance', rows: attendanceRows, type: 'attendance' },
    { title: 'Inventory status', rows: inventoryRows, type: 'inventory' },
    { title: 'Service performance', rows: serviceRows, type: 'services', money: true },
  ];
  const trendRows = availableTrends.filter(({ type }) => authorizedTypes.has(type));

  return (
    <div className="space-y-5">
      {visibleMetrics.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4" aria-label="Report summary">
          {visibleMetrics.map(({ label, value, report, icon: Icon, format, color, detail }) => (
            <button
              type="button"
              key={label}
              className="rounded-xl border bg-card p-4 text-left shadow-sm transition hover:border-primary/40 hover:shadow-md"
              title={detail}
              aria-label={`${label}: ${format === 'money' ? formatMoney(value) : formatNumber(value)}. ${detail}`}
              onClick={() => onNavigate(report)}
            >
              <span className="flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-muted-foreground">{label}</span>
                <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${color}`}><Icon className="h-4 w-4" /></span>
              </span>
              <span className="mt-3 block text-2xl font-semibold tracking-tight">
                {format === 'money' ? formatMoney(value) : formatNumber(value)}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">{detail}</span>
            </button>
          ))}
        </section>
      )}

      {visibleMetrics.length === 0 && trendRows.every(({ rows }) => !rows.length) && !serviceRows.length && !staffRows.length && !bookingRows.length && (
        <EmptyState
          title="No analytics available for these filters"
          message="There is no summary data for the selected period or the enabled report modules."
        />
      )}

      {trendRows.length > 0 && (
        <section className="grid gap-4 xl:grid-cols-2">
          {trendRows.map(({ title, rows, money }) => <TrendCard key={title} title={title} rows={rows} money={money} />)}
        </section>
      )}
      {authorizedTypes.has('services') && serviceRows.length > 0 && (
        <DataTable title="Service performance" rows={serviceRows} />
      )}
      {authorizedTypes.has('staff-performance') && staffRows.length > 0 && (
        <DataTable title="Staff performance" rows={staffRows} />
      )}
      {authorizedTypes.has('branches') && branchRows.length > 0 && (
        <DataTable title="Branch performance" rows={branchRows} />
      )}
      {authorizedTypes.has('bookings') && bookingRows.length > 0 && (
        <DataTable title="Recent bookings" rows={bookingRows} />
      )}
    </div>
  );
}

function DetailReport({ type, label, metadata, data, page, limit, sortBy, sortOrder, onSort, onPageChange, onPageSizeChange, onResetFilters }: {
  type: ReportType;
  label: string;
  metadata: AvailableReport;
  data: ReportRecord;
  page: number;
  limit: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort: (key: string) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (limit: number) => void;
  onResetFilters: () => void;
}) {
  const summary = toRecord(data.summary) || {};
  const summaryItems = Object.entries(summary).flatMap(([key, value]) => {
    if (isInternalReportField(key) || value === undefined || value === null || typeof value === 'object') return [];
    return [{ label: key, value }];
  });
  const rows = getList(data.items);
  const pagination = toRecord(data.pagination);
  const total = Number(pagination?.total ?? pagination?.totalRecords ?? pagination?.totalCount ?? pagination?.totalItems ?? pagination?.count);
  const totalPages = Math.max(1, Number(pagination?.totalPages ?? pagination?.pages) || (Number.isFinite(total) ? Math.ceil(total / limit) : 1));
  const auxiliaryTables = Object.entries(data).flatMap(([key, value]) => {
    if (key === 'items' || key === 'pagination' || key === 'summary') return [];
    const records = getList(value);
    return records.length ? [{ title: toTitle(key), rows: records }] : [];
  });
  const hasContent = summaryItems.length > 0 || rows.length > 0 || auxiliaryTables.length > 0;

  return (
    <div className="space-y-5">
      {summaryItems.length > 0 && (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label={`${label} summary`}>
          {summaryItems.map(({ label: key, value }) => (
            <MetricCard key={key} label={toTitle(key)} value={formatSummaryValue(key, value)} />
          ))}
        </section>
      )}
      {rows.length > 0 && (
        <DataTable
          title={`${label} records`}
          rows={rows}
          columnMetadata={readColumns(data.columns) || metadata.columns}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={onSort}
          pagination={pagination}
          page={page}
          limit={limit}
          totalPages={totalPages}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      )}
      {auxiliaryTables.map(({ title, rows: tableRows }) => (
        <DataTable key={title} title={title} rows={tableRows} />
      ))}
      {!hasContent && (
        <EmptyState
          title="No report data found"
          message={`No ${type.replace(/-/g, ' ')} records found for the selected period. Try widening the date range or resetting filters.`}
          action={onResetFilters}
          actionLabel="Reset filters"
        />
      )}
      {rows.length === 0 && pagination && Number.isFinite(total) && total > 0 && (
        <p className="text-center text-sm text-muted-foreground">No records on this page. Try another page or reset filters.</p>
      )}
    </div>
  );
}

function readColumns(value: unknown): ReportColumn[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const columns = value.flatMap((item) => {
    if (typeof item === 'string') return [{ key: item, label: toTitle(item) }];
    if (!item || typeof item !== 'object') return [];
    const column = item as Partial<ReportColumn>;
    if (typeof column.key !== 'string' || !column.key) return [];
    return [{ ...column, key: column.key, label: column.label || toTitle(column.key) }];
  });
  return columns.length ? columns : undefined;
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card p-4 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-2 break-words text-2xl font-semibold">{value}</p>
    </div>
  );
}

function formatSummaryValue(key: string, value: unknown) {
  if (typeof value !== 'number' && typeof value !== 'string') return String(value);
  const number = Number(value);
  if (Number.isFinite(number)) {
    const normalized = key.toLowerCase();
    return /revenue|amount|profit|value|collected|refund|expense|subtotal|discount|tax/.test(normalized)
      ? formatMoney(number)
      : /percent|rate|percentage/.test(normalized)
        ? `${formatNumber(number)}%`
        : formatNumber(number);
  }
  return String(value);
}

function TrendCard({ title, rows, money }: { title: string; rows: ReportRecord[]; money?: boolean }) {
  const points = rows.map((row) => ({
    label: String(valueAt(row, 'date', 'label', 'period', 'name') ?? '—'),
    value: Number(valueAt(row, 'revenue', 'amount', 'bookings', 'value', 'total') ?? 0),
  })).filter((point) => Number.isFinite(point.value));
  const max = Math.max(...points.map(({ value }) => value), 0);
  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm">
      <h2 className="mb-4 font-semibold">{title}</h2>
      {points.length ? (
        <div className="space-y-3">
          {points.map(({ label, value }, index) => (
            <div key={`${label}-${index}`}>
              <div className="mb-1 flex justify-between gap-3 text-xs">
                <span className="truncate">{label}</span>
                <span className="shrink-0 font-medium">{money ? formatMoney(value) : formatNumber(value)}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${max > 0 ? Math.max(2, value / max * 100) : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      ) : <p className="py-6 text-center text-sm text-muted-foreground">No trend data available for this period.</p>}
    </section>
  );
}

function DataTable({
  title,
  rows,
  columnMetadata,
  pagination,
  page,
  limit = 20,
  totalPages,
  sortBy,
  sortOrder = 'asc',
  onSort,
  onPageChange,
  onPageSizeChange,
}: {
  title: string;
  rows: ReportRecord[];
  columnMetadata?: ReportColumn[];
  pagination?: ReportRecord;
  page?: number;
  limit?: number;
  totalPages?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort?: (key: string) => void;
  onPageChange?: (page: number) => void;
  onPageSizeChange?: (limit: number) => void;
}) {
  const safeColumns = columnMetadata?.length
    ? columnMetadata.filter((column) => !isInternalReportField(column.key) && !isInternalReportField(column.label || ''))
    : [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((key) => !isInternalReportField(key)).map((key) => ({ key, label: toTitle(key) }));
  const columns = safeColumns;
  const currentPage = Number(pagination?.page ?? pagination?.currentPage) || page || 1;
  const pageCount = totalPages || Number(pagination?.totalPages ?? pagination?.pages) || 1;
  const total = Number(pagination?.total ?? pagination?.totalRecords ?? pagination?.totalCount ?? pagination?.totalItems ?? pagination?.count);
  const firstRecord = Number.isFinite(total) && total > 0 ? (currentPage - 1) * limit + 1 : 0;
  const lastRecord = Number.isFinite(total) ? Math.min(currentPage * limit, total) : rows.length;
  const pageChoices: Array<number | string> = pageCount <= 5
    ? Array.from({ length: pageCount }, (_, index) => index + 1)
    : [...new Set([1, currentPage - 1, currentPage, currentPage + 1, pageCount].filter((item) => item >= 1 && item <= pageCount))]
      .sort((left, right) => left - right)
      .flatMap((value, index, values) => index > 0 && value - values[index - 1] > 1
        ? [`ellipsis-${values[index - 1]}`, value]
        : [value]);
  const displayRows = useMemo(() => {
    if (!sortBy) return rows;
    return [...rows].sort((left, right) => {
      const leftValue = left[sortBy];
      const rightValue = right[sortBy];
      const leftNumber = Number(leftValue);
      const rightNumber = Number(rightValue);
      const comparison = typeof leftValue === 'number' && typeof rightValue === 'number'
        ? leftNumber - rightNumber
        : String(leftValue ?? '').localeCompare(String(rightValue ?? ''), undefined, { numeric: true, sensitivity: 'base' });
      return sortOrder === 'desc' ? -comparison : comparison;
    });
  }, [rows, sortBy, sortOrder]);

  return (
    <section className="rounded-xl border bg-card p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {Number.isFinite(total) && <span className="text-xs text-muted-foreground">{quantityFormat.format(total)} records</span>}
      </div>
      {rows.length && columns.length ? (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-muted/80 text-xs text-muted-foreground">
                <tr>{columns.map((column) => (
                  <th key={column.key} aria-sort={sortBy === column.key ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined} className="whitespace-nowrap border-b px-3 py-2 font-semibold">
                    {onSort ? (
                      <button type="button" className="inline-flex items-center gap-1 hover:text-foreground" onClick={() => onSort(column.key)}>
                        {column.label || toTitle(column.key)}
                        {sortBy === column.key && <span aria-hidden="true">{sortOrder === 'asc' ? '↑' : '↓'}</span>}
                      </button>
                    ) : column.label || toTitle(column.key)}
                  </th>
                ))}</tr>
              </thead>
              <tbody>
                {displayRows.map((row, index) => (
                  <tr key={String(row.id ?? row.bookingId ?? row.invoiceId ?? index)} className="border-b last:border-0 hover:bg-muted/30">
                    {columns.map((column) => <td key={column.key} className="max-w-[280px] px-3 py-3 align-top">{formatCell(row[column.key], column)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {onPageChange && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Showing {firstRecord}–{lastRecord} of {Number.isFinite(total) ? quantityFormat.format(total) : '—'} records · Page {currentPage} of {pageCount}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button type="button" size="sm" variant="outline" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>Previous</Button>
                {pageChoices.map((choice) => typeof choice === 'number' ? (
                  <Button
                    key={choice}
                    type="button"
                    size="sm"
                    variant={choice === currentPage ? 'default' : 'outline'}
                    aria-current={choice === currentPage ? 'page' : undefined}
                    onClick={() => onPageChange(choice)}
                  >{choice}</Button>
                ) : <span key={choice} className="px-1 text-muted-foreground" aria-hidden="true">…</span>)}
                <Button type="button" size="sm" variant="outline" disabled={currentPage >= pageCount} onClick={() => onPageChange(currentPage + 1)}>Next</Button>
                <Select value={String(limit)} onValueChange={(value) => onPageSizeChange?.(Number(value))}>
                  <SelectTrigger className="h-8 w-[105px]" aria-label="Rows per page"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[20, 50, 100].map((option) => <SelectItem key={option} value={String(option)}>{option} / page</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </>
      ) : <p className="py-8 text-center text-sm text-muted-foreground">No business records to display.</p>}
    </section>
  );
}

function formatCell(value: unknown, column?: ReportColumn): ReactNode {
  if (value === undefined || value === null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  const formatHint = `${column?.format || ''} ${column?.type || ''} ${column?.key || ''}`.toLowerCase();
  if (typeof value === 'number') {
    if (/currency|money|amount|revenue|price|value|profit|collected|refund|tax/.test(formatHint)) return formatMoney(value);
    return quantityFormat.format(value);
  }
  if (typeof value === 'string') {
    if (/currency|money|amount|revenue|price|value|profit|collected|refund|tax/.test(formatHint) && value.trim() && Number.isFinite(Number(value))) {
      return formatMoney(Number(value));
    }
    if (column?.type === 'date' || /date|createdat|updatedat|time/.test(column?.key || '') || /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return formatReportDate(value);
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date.toLocaleString();
    }
    if (/status/.test(column?.key || '')) {
      const normalized = value.toLowerCase().replace(/[\s_-]+/g, '');
      const badgeColor = /^(active|present|paid|completed|success|confirmed|in)$/i.test(normalized)
        ? 'bg-emerald-500/10 text-emerald-700'
        : /pending|halfday|partial/i.test(normalized)
          ? 'bg-amber-500/10 text-amber-700'
          : /cancel|absent|failed|outofstock|inactive|rejected/i.test(normalized)
            ? 'bg-rose-500/10 text-rose-700'
            : 'bg-muted text-muted-foreground';
      return <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${badgeColor}`}>{value.replace(/[_-]/g, ' ')}</span>;
    }
    return value;
  }
  if (Array.isArray(value)) return value.map((item) => formatCell(item)).join(', ');
  const record = value as Record<string, unknown>;
  const text = record.name ?? record.label ?? record.title ?? record.firstName;
  if (text !== undefined) return String(text);
  return Object.entries(record)
    .filter(([key, item]) => !isInternalReportField(key) && (item === null || ['string', 'number', 'boolean'].includes(typeof item)))
    .map(([key, item]) => `${toTitle(key)}: ${String(item ?? '—')}`)
    .join(' · ') || '—';
}

function toTitle(value: string) {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function EmptyState({ title, message, action, actionLabel }: { title: string; message: string; action?: () => void; actionLabel?: string }) {
  return (
    <div className="rounded-xl border border-dashed bg-card px-5 py-12 text-center">
      <BarChart3 className="mx-auto h-9 w-9 text-muted-foreground/60" />
      <h2 className="mt-3 font-semibold">{title}</h2>
      <p className="mx-auto mt-1 max-w-lg text-sm text-muted-foreground">{message}</p>
      {action && actionLabel && <Button type="button" variant="outline" className="mt-4" onClick={action}>{actionLabel}</Button>}
    </div>
  );
}

function ReportSkeleton() {
  return (
    <div className="animate-pulse space-y-5" aria-label="Loading report">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index} className="h-28 rounded-xl bg-muted" />)}
      </div>
      <div className="h-64 rounded-xl bg-muted" />
      <div className="h-72 rounded-xl bg-muted" />
    </div>
  );
}

function ErrorState({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="rounded-xl border border-destructive/30 bg-card p-8 text-center">
      <AlertCircle className="mx-auto h-8 w-8 text-destructive" />
      <h2 className="mt-3 font-semibold">Unable to load this report</h2>
      <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      <Button type="button" className="mt-4" variant="outline" onClick={retry}>Retry</Button>
    </div>
  );
}
