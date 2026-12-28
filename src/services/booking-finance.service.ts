import apiClient from '@/lib/api-client'

export type FinancePeriod = 'today' | 'week' | 'month' | 'year' | 'custom'
export type FinanceGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly'
export type FinanceApprovalStatus = 'PENDING' | 'HELD' | 'APPROVED' | 'REJECTED' | 'MANUAL_REVIEW'
export type FinanceSettlementStatus = 'NOT_READY' | 'ELIGIBLE' | 'PROCESSING' | 'PAID' | 'FAILED' | 'REVERSED' | 'MANUAL_REVIEW'
export type VendorSettlementStatus = 'PROCESSING' | 'PENDING' | 'QUEUED' | 'PAID' | 'FAILED' | 'REVERSED' | 'MANUAL_REVIEW'

export interface FinanceFilters {
  page?: number
  limit?: number
  search?: string
  vendorId?: string
  salonId?: string
  branchId?: string
  customerId?: string
  staffId?: string
  bookingId?: string
  startDate?: string
  endDate?: string
  approvalStatus?: FinanceApprovalStatus
  settlementStatus?: FinanceSettlementStatus
  paymentStatus?: 'COMPLETED'
  transactionType?: string
  sortBy?: 'createdAt' | 'bookingAmount' | 'commissionAmount' | 'vendorPayableAmount' | 'approvalStatus' | 'settlementStatus'
  sortOrder?: 'asc' | 'desc'
  status?: VendorSettlementStatus
}

export interface FinancePagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}

export interface FinancePage<T> {
  data: T[]
  items?: T[]
  pagination: FinancePagination
}

export interface FinancialPeriodTotals {
  bookingAmount: string | null
  commission: string | null
  vendorPayable: string | null
  pending: string | null
  settled: string | null
}

export interface FinancialTrendPoint extends FinancialPeriodTotals {
  period: string
  approved?: string | null
  processing?: string | null
  failed?: string | null
}

export interface FinanceDashboard {
  summary: {
    totalBookingAmount: string | null
    totalCommission: string | null
    totalVendorPayable: string | null
    totalWalletAmount: string | null
    totalPendingWallet: string | null
    totalAvailableWallet: string | null
    totalPendingSettlement: string | null
    totalSettled: string | null
    [key: string]: string | null
  }
  today: FinancialPeriodTotals
  week: FinancialPeriodTotals
  month: FinancialPeriodTotals
  year: FinancialPeriodTotals
  settlement: {
    readyToSendToday: string | null
    pendingApproval: string | null
    processing: string | null
    settledToday: string | null
    eligibleVendorCount: number
    eligibleTransactionCount: number
  }
  selectedPeriod?: FinancePeriod
  selected?: FinancialPeriodSummary
  series: FinancialTrendPoint[]
}

export interface FinancialPeriodSummary extends FinancialPeriodTotals {
  period: { from: string; to: string }
  approved?: string
  processing?: string
  failed?: string
}

export interface FinancialTransaction {
  transactionId: string
  bookingId: string
  customer: Record<string, unknown>
  vendor: Record<string, unknown>
  salon: Record<string, unknown>
  branch: Record<string, unknown> | null
  bookingAmount: string | null
  commissionRate: string | null
  commissionAmount: string | null
  vendorGrossAmount: string | null
  vendorPayableAmount: string | null
  transactionType: string
  paymentStatus: string
  approvalStatus: string
  settlementStatus: string
  razorpayReference: string | null
  createdAt: string
  approvedAt: string | null
  settledAt: string | null
  booking?: Record<string, unknown>
  walletEntries?: Record<string, unknown>[]
  settlements?: Record<string, unknown>[]
  auditLogs?: Record<string, unknown>[]
}

export interface PendingSettlement {
  totalEligibleAmount: string | null
  todaySettlementAmount: string | null
  pendingApprovalAmount: string | null
  processingAmount: string | null
  failedAmount: string | null
  eligibleVendorCount: number
  eligibleTransactionCount: number
  payoutConfigured?: boolean
  nextSettlementAt: string | null
  data: FinancialTransaction[]
  pagination: FinancePagination
}

export interface FinanceSettlement {
  settlementId: string
  vendor: Record<string, unknown>
  salon?: Record<string, unknown> | null
  branch?: Record<string, unknown> | null
  amount: string | null
  status: VendorSettlementStatus
  razorpayReference: string | null
  initiatedAt: string
  completedAt: string | null
  failureReason: string | null
  auditLogs?: Record<string, unknown>[]
  [key: string]: unknown
}

export interface CommissionSettings {
  commissionType: 'PERCENTAGE' | 'FIXED'
  commissionValue: number
  currency: string
  status: 'ACTIVE' | 'INACTIVE'
  effectiveFrom: string
}

export interface SettlementSettings {
  settlementMode: 'MANUAL' | 'AUTOMATIC'
  intervalValue: number
  intervalUnit: 'SECONDS' | 'MINUTES' | 'HOURS' | 'DAYS' | 'WEEKS' | 'MONTHS'
  minimumSettlementAmount: string
  autoSettlementEnabled: boolean
  nextSettlementAt: string | null
  sourceAccountNumber?: string | null
  sourceAccountConfigured?: boolean
}

export interface VendorWalletSummary {
  wallet: {
    pendingBalance: string | null
    availableBalance: string | null
    processingBalance: string | null
    paidBalance: string | null
    currency: string
  }
  totals: {
    totalBookingValue: string | null
    totalCommission: string | null
    totalVendorPayable: string | null
    totalCredited: string | null
    totalDebited: string | null
    commissionDeducted: string | null
    totalSettled: string | null
  }
  recentTransactions: Array<{
    id: string
    transactionReference: string
    bookingNumber: string | null
    salonName: string | null
    branchName: string | null
    type: string
    bucket: string
    amount: string | null
    balanceBefore: string | null
    balanceAfter: string | null
    status: string
    createdAt: string
    description?: string | null
    paymentMethod?: string | null
    direction?: string | null
  }>
}

export interface VendorWalletActivity {
  id: string
  transactionReference: string
  bookingNumber: string | null
  salonName: string | null
  branchName: string | null
  bookingAmount?: string | null
  commissionAmount?: string | null
  vendorPayableAmount?: string | null
  type: string
  bucket: string
  amount: string | null
  balanceBefore: string | null
  balanceAfter: string | null
  status: string
  createdAt: string
  description?: string | null
  paymentMethod?: string | null
  direction?: string | null
}

export interface WalletLedgerEntry {
  id: string
  transactionReference?: string
  bookingNumber?: string | null
  salonName?: string | null
  branchName?: string | null
  type: string
  bucket: string
  amount: string | null
  balanceBefore: string | null
  balanceAfter: string | null
  reference: string | null
  description: string | null
  createdAt: string
  processedAt: string | null
  razorpayReference: string | null
  paymentReference: string | null
  paymentMethod?: string | null
  direction?: string | null
  wallet?: {
    vendorId: string
    vendor: Record<string, unknown>
  }
  bookingFinance: {
    bookingId: string
    customer?: Record<string, unknown>
    salon?: Record<string, unknown>
    branch?: Record<string, unknown> | null
  } | null
  settlement: {
    id: string
    status: string
    razorpayPayoutId: string | null
    utr: string | null
  } | null
}

export interface FinanceReport {
  summary: FinanceDashboard['summary']
  today: FinancialPeriodTotals
  yesterday: FinancialPeriodTotals
  week: FinancialPeriodTotals
  lastWeek: FinancialPeriodTotals
  month: FinancialPeriodTotals
  lastMonth: FinancialPeriodTotals
  year: FinancialPeriodTotals
  todayBookingAmount: string
  todayCommission: string
  todayVendorPayable: string
  todayPendingSettlement: string
  todaySettled: string
  weekBookingAmount: string
  weekCommission: string
  weekVendorPayable: string
  weekPendingSettlement: string
  weekSettled: string
  monthBookingAmount: string
  monthCommission: string
  monthVendorPayable: string
  monthPendingSettlement: string
  monthSettled: string
  yearBookingAmount: string
  yearCommission: string
  yearVendorPayable: string
  yearPendingSettlement: string
  yearSettled: string
  selectedPeriod: FinancePeriod
  selected: Omit<FinancialPeriodSummary, 'period'>
  pendingSettlement: {
    todaySettlementAmount: string
    pendingApprovalAmount: string
    processingAmount: string
    alreadySettledToday: string
    eligibleVendorCount: number
    eligibleTransactionCount: number
  }
  series: FinanceDashboard['series']
  allTime: { bookingRevenue: string; commission: string; vendorPayable: string }
}

export interface VendorPayoutAccount {
  id: string
  accountHolderName: string
  bankName: string
  accountNumber: string
  ifscCode: string
  accountType: 'SAVINGS' | 'CURRENT' | 'SALARY' | 'OTHER'
  isVerified: boolean
  razorpayAccountLinked: boolean
  createdAt: string
  updatedAt: string
}

export interface VendorFinanceLookup {
  id: string
  name: string
  label?: string
}

export interface VendorFinanceLookupPage {
  data: VendorFinanceLookup[]
  items: VendorFinanceLookup[]
  pagination: FinancePagination
}

const value = <T>(response: { data?: { data?: T } }): T => {
  if (response.data?.data === undefined) throw new Error('The finance API returned an empty data payload.')
  return response.data.data
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const pageValue = <T>(response: { data?: { data?: FinancePage<T> } }): FinancePage<T> => {
  const page = value<FinancePage<T> | null>(response)
  if (!page) throw new Error('The finance API returned an invalid transaction list.')
  const rows = Array.isArray(page.data) ? page.data : page.items
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'object' || row === null)) {
    throw new Error('The finance API returned an invalid transaction list.')
  }
  return page
}

const reportParams = (period: FinancePeriod, granularity: FinanceGranularity, startDate?: string, endDate?: string) => ({
  period,
  granularity,
  ...(period === 'custom' ? { startDate, endDate } : {}),
})

export const bookingFinanceService = {
  getFinanceReport: async (period: FinancePeriod, granularity: FinanceGranularity, startDate?: string, endDate?: string, signal?: AbortSignal) => {
    const report = value<FinanceReport | null>(await apiClient.get('/admin/booking-finance/reports', { params: reportParams(period, granularity, startDate, endDate), signal }))
    if (!report || !isRecord(report.summary) || !Array.isArray(report.series)) {
      throw new Error('The finance API returned an invalid report.')
    }
    return report
  },
  getWalletLedger: async (filters: Pick<FinanceFilters, 'page' | 'limit' | 'startDate' | 'endDate' | 'bookingId' | 'sortBy' | 'sortOrder'>, signal?: AbortSignal) =>
    pageValue<WalletLedgerEntry>(await apiClient.get('/admin/booking-finance/ledger', { params: filters, signal })),
  getVendorWalletEntries: async (filters: Pick<FinanceFilters, 'page' | 'limit' | 'startDate' | 'endDate'> & {
    search?: string
    bookingNumber?: string
    transactionReference?: string
    salonName?: string
    branchName?: string
    type?: string
    bucket?: string
    status?: string
    sortBy?: 'createdAt'
    sortOrder?: 'asc' | 'desc'
  }, signal?: AbortSignal) =>
    pageValue<VendorWalletActivity>(await apiClient.get('/vendor/finance/wallet/transactions', { params: filters, signal })),
  getVendorWalletEntry: async (id: string, signal?: AbortSignal) =>
    value<VendorWalletActivity>(await apiClient.get(`/vendor/finance/wallet/transactions/${encodeURIComponent(id)}`, { signal })),
  getDashboard: async (period: FinancePeriod, granularity: FinanceGranularity, startDate?: string, endDate?: string, signal?: AbortSignal) => {
    const dashboard = value<FinanceDashboard | null>(await apiClient.get('/booking/commission/dashboard', { params: reportParams(period, granularity, startDate, endDate), signal }))
    if (!dashboard || !isRecord(dashboard.summary) || !isRecord(dashboard.today) || !isRecord(dashboard.week)
      || !isRecord(dashboard.month) || !isRecord(dashboard.year) || !isRecord(dashboard.settlement)
      || !Array.isArray(dashboard.series)) {
      throw new Error('The booking finance API returned an invalid wallet summary.')
    }
    return dashboard
  },
  getSummary: async (period: FinancePeriod, startDate?: string, endDate?: string, signal?: AbortSignal) =>
    value<FinancialPeriodSummary>(await apiClient.get('/booking/commission/summary', { params: { period, ...(period === 'custom' ? { startDate, endDate } : {}) }, signal })),
  getTransactions: async (filters: FinanceFilters, signal?: AbortSignal) =>
    value<FinancePage<FinancialTransaction>>(await apiClient.get('/booking/commission/transactions', { params: filters, signal })),
  getTransaction: async (id: string, signal?: AbortSignal) =>
    value<FinancialTransaction>(await apiClient.get(`/booking/commission/transactions/${encodeURIComponent(id)}`, { signal })),
  getPendingSettlement: async (page: number, limit: number, signal?: AbortSignal) =>
    value<PendingSettlement>(await apiClient.get('/booking/commission/pending-settlement', { params: { page, limit }, signal })),
  getSettlements: async (filters: FinanceFilters, signal?: AbortSignal) =>
    value<FinancePage<FinanceSettlement>>(await apiClient.get('/booking/commission/settlements', { params: filters, signal })),
  getSettlement: async (id: string, signal?: AbortSignal) =>
    value<FinanceSettlement>(await apiClient.get(`/booking/commission/settlements/${encodeURIComponent(id)}`, { signal })),
  approveTransaction: async (id: string, remarks?: string) =>
    value<FinancialTransaction>(await apiClient.post(`/booking/commission/transactions/${encodeURIComponent(id)}/approve`, { remarks })),
  rejectTransaction: async (id: string, remarks?: string) =>
    value<FinancialTransaction>(await apiClient.post(`/booking/commission/transactions/${encodeURIComponent(id)}/reject`, { remarks })),
  holdTransaction: async (id: string, remarks?: string) =>
    value<FinancialTransaction>(await apiClient.post(`/admin/booking-finance/transactions/${encodeURIComponent(id)}/hold`, { remarks })),
  processSettlement: async (id: string) =>
    value<FinanceSettlement>(await apiClient.post(`/booking/commission/settlements/${encodeURIComponent(id)}/process`)),
  startVendorSettlement: async (vendorId: string) =>
    value<FinanceSettlement>(await apiClient.post(`/admin/booking-finance/settlements/vendors/${encodeURIComponent(vendorId)}`)),
  retrySettlement: async (id: string) =>
    value<{ originalSettlementId: string; retry: FinanceSettlement }>(await apiClient.post(`/booking/commission/settlements/${encodeURIComponent(id)}/retry`)),
  getCommissionSettings: async (signal?: AbortSignal) =>
    value<CommissionSettings | null>(await apiClient.get('/booking/commission/settings', { signal })),
  updateCommissionSettings: async (settings: Pick<CommissionSettings, 'commissionType' | 'commissionValue' | 'currency'>) =>
    value<CommissionSettings>(await apiClient.put('/booking/commission/settings', settings)),
  getSettlementSettings: async (signal?: AbortSignal) =>
    value<SettlementSettings>(await apiClient.get('/booking/commission/settlement-settings', { signal })),
  updateSettlementSettings: async (settings: Omit<SettlementSettings, 'nextSettlementAt' | 'sourceAccountConfigured' | 'minimumSettlementAmount'> & { minimumSettlementAmount: number; sourceAccountNumber?: string; payoutMode: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI' }) =>
    value<SettlementSettings>(await apiClient.put('/booking/commission/settlement-settings', settings)),
  getVendorWallet: async (signal?: AbortSignal) => {
    const wallet = value<VendorWalletSummary | null>(await apiClient.get('/vendor/finance/wallet', { signal }))
    if (!wallet || !isRecord(wallet.wallet) || !isRecord(wallet.totals) || !Array.isArray(wallet.recentTransactions)
      || wallet.recentTransactions.some((row) => !isRecord(row))) {
      throw new Error('The vendor wallet API returned an invalid response.')
    }
    return wallet
  },
  getVendorFinanceLookup: async (type: 'salons' | 'branches', search: string, page: number, signal: AbortSignal, salonId?: string) =>
    value<VendorFinanceLookupPage>(await apiClient.get(`/vendor/finance/lookups/${type}`, {
      params: { search: search || undefined, page, limit: 10, salonId: salonId || undefined },
      signal,
    })),
  getVendorTransactions: async (filters: FinanceFilters, signal?: AbortSignal) =>
    value<FinancePage<FinancialTransaction>>(await apiClient.get('/vendor/wallet/transactions', { params: filters, signal })),
  getVendorTransaction: async (id: string, signal?: AbortSignal) =>
    value<FinancialTransaction>(await apiClient.get(`/vendor/wallet/transactions/${encodeURIComponent(id)}`, { signal })),
  getVendorSettlements: async (filters: FinanceFilters, signal?: AbortSignal) =>
    value<FinancePage<FinanceSettlement>>(await apiClient.get('/vendor/wallet/settlements', { params: filters, signal })),
  getVendorPayoutAccount: async (signal?: AbortSignal) =>
    value<VendorPayoutAccount | null>(await apiClient.get('/vendor/finance/payout-account', { signal })),
  updateVendorPayoutAccount: async (account: Pick<VendorPayoutAccount, 'accountHolderName' | 'bankName' | 'ifscCode' | 'accountType'> & { accountNumber: string }) =>
    value<VendorPayoutAccount>(await apiClient.put('/vendor/finance/payout-account', account)),
}
