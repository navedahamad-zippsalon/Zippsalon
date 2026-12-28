import apiClient from '@/lib/api-client'
import type { InventoryTransaction } from '@/types/inventory'

export interface InventoryAnalyticsFilters {
  salonId?: string
  branchId?: string
  categoryId?: string
  productId?: string
  serviceId?: string
  startDate?: string
  endDate?: string
}

export interface InventoryTransactionFilters extends InventoryAnalyticsFilters {
  bookingId?: string
  staffId?: string
  type?: string
}

export interface InventoryConsumptionAnalytics {
  startDate: string
  endDate: string
  productsConsumedToday: number
  transactionsToday: number
  daily: Array<{ day: string; unit: string; quantity: number; transactionCount: number }>
  weekly: Array<{ week: string; unit: string; quantity: number; transactionCount: number }>
  monthly: Array<{ month: string; unit: string; quantity: number; transactionCount: number }>
  products: Array<{ productId: string; productName: string; unit: string; quantity: number; transactionCount: number }>
  services: Array<{ serviceId: string | null; serviceName: string; productId: string; productName: string; unit: string; quantity: number; transactionCount: number }>
  branches: Array<{ branchId: string | null; branchName: string; unit: string; quantity: number; transactionCount: number }>
  staff: Array<{ staffId: string | null; staffName: string; unit: string; quantity: number; transactionCount: number }>
}

export type InventoryReportPeriod = 'MORNING' | 'EVENING'

export interface DailyInventoryReportSettings {
  id?: string
  salonId: string
  branchId: string | null
  connectionId: string | null
  templateId: string | null
  recipient: string
  timezone: string
  reportTime?: string
  morningEnabled: boolean
  eveningEnabled: boolean
  morningReportTime: string
  eveningReportTime: string
  includeProductConsumption: boolean
  includeLowStockAlerts: boolean
  includeDailyServiceSummary: boolean
  enabled: boolean
  updatedAt?: string
}

export interface DailyInventoryReportSnapshot {
  salonName: string
  date: string
  period?: InventoryReportPeriod
  totalCustomers: number
  totalServices: number
  products: Array<{ name: string; consumed: string; closing: string; unit: string; lowStock: boolean }>
  services: Array<{ serviceName: string; productName: string; quantity: string; unit: string }>
  staff: Array<{ staffName: string; productName: string; quantity: string; unit: string }>
}

const dataOf = <T>(response: { data: { data: T } }) => response.data.data

export const inventoryReportService = {
  getConsumptionAnalytics: async (filters: InventoryAnalyticsFilters, signal?: AbortSignal) =>
    dataOf<InventoryConsumptionAnalytics>(await apiClient.get('/inventory/reports/consumption', { params: filters, signal })),

  getTransactions: async (filters: InventoryTransactionFilters & { page: number; limit: number }, signal?: AbortSignal) => {
    const response = await apiClient.get('/inventory/transactions', { params: filters, signal })
    const root = response.data.data || {}
    return {
      items: (root.items || []) as InventoryTransaction[],
      pagination: root.pagination as { page: number; limit: number; total: number; totalPages: number },
    }
  },

  getExtraConsumptions: async (filters: InventoryTransactionFilters & { page: number; limit: number }, signal?: AbortSignal) => {
    const response = await apiClient.get('/inventory/consumption/extra', { params: filters, signal })
    const root = response.data.data || {}
    return {
      items: (root.items || []) as Array<Record<string, unknown>>,
      pagination: root.pagination as { page: number; limit: number; total: number; totalPages: number },
    }
  },

  getDailySettings: async (salonId: string, branchId?: string) =>
    dataOf<DailyInventoryReportSettings | null>(await apiClient.get('/inventory/reports/daily/settings', { params: { salonId, branchId } })),

  saveDailySettings: async (settings: Omit<DailyInventoryReportSettings, 'id' | 'updatedAt'>) =>
    dataOf<DailyInventoryReportSettings>(await apiClient.put('/inventory/reports/daily/settings', settings)),

  getDailyPreview: async (salonId: string, branchId?: string, period: InventoryReportPeriod = 'EVENING') =>
    dataOf<{ report: DailyInventoryReportSnapshot; messages: string[] }>(
      await apiClient.get('/inventory/reports/daily/preview', { params: { salonId, branchId, period } }),
    ),

  sendTestReport: async (salonId: string, branchId?: string) =>
    dataOf<{ queued: number; recipient: string }>(
      await apiClient.post('/inventory/reports/daily/test', { salonId, branchId }),
    ),

  getDailyHistory: async (salonId: string, branchId?: string, limit = 30) =>
    dataOf<Array<Record<string, unknown>>>(
      await apiClient.get('/inventory/reports/daily/history', { params: { salonId, branchId, limit } }),
    ),

  retryDailyReport: async (id: string) =>
    dataOf<Record<string, unknown>>(await apiClient.post(`/inventory/reports/daily/history/${encodeURIComponent(id)}/retry`)),
}
