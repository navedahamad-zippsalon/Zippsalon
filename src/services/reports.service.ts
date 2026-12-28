import apiClient from '@/lib/api-client';

export type ReportType = string;

export type ReportPeriod =
  | 'today'
  | 'yesterday'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'last7days'
  | 'last30days'
  | 'custom';

export type ReportExportFormat = 'csv' | 'xlsx' | 'pdf';
export type ReportShareFormat = ReportExportFormat;

export type ReportFilters = {
  [key: string]: string | number | undefined;
  vendorId?: string;
  salonId?: string;
  branchId?: string;
  startDate?: string;
  endDate?: string;
  period?: ReportPeriod;
  staffId?: string;
  customerId?: string;
  serviceId?: string;
  productId?: string;
  categoryId?: string;
  search?: string;
  status?: string;
  bookingStatus?: string;
  attendanceStatus?: string;
  paymentStatus?: string;
  transactionStatus?: string;
  paymentMethod?: string;
  bookingSource?: string;
  designation?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
};
export type ReportFilterKey = Extract<keyof ReportFilters, string>;

export type ReportRecord = Record<string, unknown>;
export type ReportOption = Record<string, unknown> | string;
export type ReportColumn = { key: string; label?: string; type?: string; format?: string };

export type AvailableReport = {
  key: ReportType;
  title: string;
  category?: string;
  path?: string;
  description?: string;
  available: boolean;
  dataAvailable: boolean;
  recordCount: number;
  source?: string;
  exportFormats: string[];
  columns?: ReportColumn[];
  filters?: Array<{ key: string; label: string; type?: string; options?: Array<{ label: string; value: string }> }>;
};

export type ReportFiltersResponse = {
  vendors: ReportOption[];
  salons: ReportOption[];
  branches: ReportOption[];
  countries: ReportOption[];
  cities: ReportOption[];
};

const cleanParams = (filters: ReportFilters) => Object.fromEntries(
  Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ''),
);

const unwrapRecord = (body: unknown): ReportRecord => {
  if (!body || typeof body !== 'object') return {};
  const record = body as Record<string, unknown>;
  const data = record.data;
  return data && typeof data === 'object' && !Array.isArray(data) ? data as ReportRecord : record as ReportRecord;
};

const endpointPath = (type: ReportType, path?: string) => {
  if (path?.startsWith('/reports/')) return path;
  if (path?.startsWith('/') && !path.startsWith('//')) return `/reports${path}`;
  return `/reports/${encodeURIComponent(type)}`;
};

export const reportsService = {
  getAvailableReports: async (filters: ReportFilters = {}, signal?: AbortSignal): Promise<AvailableReport[]> => {
    const response = await apiClient.get<unknown>('/reports/available', { params: cleanParams(filters), signal });
    const body = unwrapRecord(response.data);
    const reports = Array.isArray(body.reports) ? body.reports : [];
    return reports.flatMap((item) => {
      if (!item || typeof item !== 'object') return [];
      const report = item as Partial<AvailableReport>;
      if (typeof report.key !== 'string' || !report.key.trim()) return [];
      return [{
        ...report,
        key: report.key,
        title: typeof report.title === 'string' && report.title.trim() ? report.title : report.key,
        available: report.available !== false,
        dataAvailable: report.dataAvailable === true,
        recordCount: Number.isFinite(Number(report.recordCount)) ? Number(report.recordCount) : 0,
        exportFormats: Array.isArray(report.exportFormats)
          ? report.exportFormats.filter((format): format is string => typeof format === 'string')
          : [],
      }];
    });
  },
  getReportsAnalytics: async (filters: ReportFilters = {}, signal?: AbortSignal): Promise<ReportRecord> => {
    const response = await apiClient.get<unknown>('/reports/analytics', { params: cleanParams(filters), signal });
    return unwrapRecord(response.data);
  },
  getReport: async (type: ReportType, path: string | undefined, filters: ReportFilters = {}, signal?: AbortSignal): Promise<ReportRecord> => {
    const response = await apiClient.get<unknown>(endpointPath(type, path), {
      params: cleanParams(filters),
      signal,
    });
    return unwrapRecord(response.data);
  },
  getReportSummary: async (type: ReportType, path: string | undefined, filters: ReportFilters = {}, signal?: AbortSignal): Promise<ReportRecord> => {
    const response = await apiClient.get<unknown>(`${endpointPath(type, path)}/summary`, {
      params: cleanParams(filters),
      signal,
    });
    return unwrapRecord(response.data);
  },
  exportReport: (type: ReportType, path: string | undefined, format: ReportExportFormat, filters: ReportFilters = {}) =>
    apiClient.get<Blob>(`${endpointPath(type, path)}/export`, {
      params: { ...cleanParams(filters), format },
      responseType: 'blob',
    }),
  getWhatsAppStatus: async (signal?: AbortSignal): Promise<ReportRecord> => {
    const response = await apiClient.get<unknown>('/reports/whatsapp/status', { signal });
    return unwrapRecord(response.data);
  },
  sendReportWhatsApp: async (
    type: ReportType,
    path: string | undefined,
    payload: {
      recipient: string;
      format: ReportShareFormat;
      filters: ReportFilters;
      includeSummary: boolean;
    },
  ): Promise<ReportRecord> => {
    const response = await apiClient.post<unknown>(
      `${endpointPath(type, path)}/whatsapp`,
      payload,
    );
    return unwrapRecord(response.data);
  },
  getFilters: async (filters: ReportFilters = {}, signal?: AbortSignal): Promise<ReportFiltersResponse> => {
    const response = await apiClient.get<unknown>('/reports/filters', {
      params: cleanParams(filters),
      signal,
    });
    const result = unwrapRecord(response.data) as Partial<ReportFiltersResponse>;
    return {
      vendors: Array.isArray(result.vendors) ? result.vendors : [],
      salons: Array.isArray(result.salons) ? result.salons : [],
      branches: Array.isArray(result.branches) ? result.branches : [],
      countries: Array.isArray(result.countries) ? result.countries : [],
      cities: Array.isArray(result.cities) ? result.cities : [],
    };
  },
};
