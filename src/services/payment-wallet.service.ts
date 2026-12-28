import apiClient from '@/lib/api-client'

export interface PaymentWalletFilters {
  page?: number
  limit?: number
  search?: string
  startDate?: string
  endDate?: string
  vendorName?: string
  salonName?: string
  branchName?: string
  customerName?: string
  customerContact?: string
  bookingNumber?: string
  transactionReference?: string
  status?: string
  refundStatus?: string
  customerId?: string
  approvalStatus?: string
  settlementStatus?: string
  settlementRecordStatus?: string
  paymentMethod?: string
  paymentTransactionType?: string
  transactionType?: string
  walletTransactionType?: string
  walletTransactionStatus?: string
  customerStatus?: string
  ledgerStatus?: string
  period?: string
  sortBy?: 'createdAt' | 'amount' | 'status'
  sortOrder?: 'asc' | 'desc'
}

export interface PaymentWalletPage<T> {
  data: T[]
  items?: T[]
  pagination: {
    page: number
    limit: number
    total: number
    totalPages: number
    hasNextPage: boolean
    hasPreviousPage: boolean
  }
}

export interface PaymentWalletLookup {
  id: string
  name: string
  label?: string
  email?: string
  phone?: string
  salonName?: string | null
}

export interface PaymentWalletPayment {
  id: string
  transactionReference: string
  paymentReference: string | null
  bookingNumber: string
  bookingId: string
  customerName: string
  customerMobile: string
  vendorName: string
  salonName: string
  branchName: string | null
  amount: number | string | null
  paymentMethod: string
  transactionType: 'PAYMENT'
  gateway: string | null
  status: string
  approvalStatus: string | null
  settlementStatus: string | null
  createdAt: string
  completedAt: string | null
}

export interface WalletOverview {
  pendingWallet: number | string | null
  availableWallet: number | string | null
  processingWallet: number | string | null
  settledWallet: number | string | null
  totalWallet: number | string | null
  totalEarned: number | string | null
  totalCommission: number | string | null
  totalVendorPayable: number | string | null
  transactionCount: number
}

export interface WalletLedger {
  id: string
  transactionReference: string
  bookingNumber: string | null
  vendorName: string
  salonName: string | null
  branchName: string | null
  type: string
  amount: number | string | null
  balanceBefore: number | string | null
  balanceAfter: number | string | null
  status: string
  bucket: string
  createdAt: string
  description?: string | null
  paymentMethod?: string | null
  direction?: string | null
}

export interface CommissionTransaction {
  id: string
  commissionReference: string
  bookingNumber: string
  vendorName: string
  salonName: string
  branchName: string | null
  bookingAmount: number | string | null
  commissionRate: number | string | null
  commissionAmount: number | string | null
  vendorPayable: number | string | null
  approvalStatus: string
  actions: {
    approve: {
      visible: boolean
      allowed: boolean
      label: string
    }
    hold: {
      visible: boolean
      allowed: boolean
      label: string
    }
  }
  settlementStatus: string
  createdAt: string
  vendorId?: string
}

export interface SettlementHistoryItem {
  id: string
  settlementReference: string | null
  vendorName: string
  salonNames: string[]
  branchNames: string[]
  amount: number | string | null
  status: string
  razorpayReference: string | null
  initiatedAt: string
  completedAt: string | null
  failureReason: string | null
}

export interface CustomerWallet {
  id: string
  customerId: string
  customerName: string
  mobile: string | null
  email: string | null
  balance: number | string | null
  currency: string
  totalCredit: number | string | null
  totalDebit: number | string | null
  lastTransaction?: {
    transactionReference: string
    amount: number | string | null
    type: string
    status: string
    createdAt: string
  } | null
  status: string
}

export interface RefundRecord {
  id: string
  refundReference: string
  paymentReference: string
  bookingNumber: string
  customerName: string
  customerMobile: string
  customerEmail: string
  vendorName: string
  salonName: string
  branchName: string | null
  paymentAmount: number | string | null
  refundAmount: number | string | null
  currency: string
  reason: string
  status: string
  gateway: string
  gatewayRefundId: string | null
  failureReason: string | null
  processedAt: string | null
  developmentRecord: boolean
  createdAt: string
}

export interface CustomerWalletTransaction {
  id: string
  transactionReference: string
  customerName: string
  mobile: string | null
  bookingNumber: string | null
  type: string
  amount: number | string | null
  status: string
  description: string | null
  createdAt: string
  paymentMethod?: string | null
  balanceAfter?: number | string | null
  direction?: string | null
}

export interface PaymentOverview {
  totalPayments: number
  successfulPayments: { count: number; amount: number | string }
  pendingPayments: { count: number; amount: number | string }
  failedPayments: { count: number; amount: number | string }
  refundedPayments: { count: number; amount: number | string }
  todayRevenue: number | string
}

export interface PendingSettlementSummary {
  totalEligibleAmount: number | string
  todaySettlementAmount: number | string
  pendingApprovalAmount: number | string
  processingAmount: number | string
  failedAmount: number | string
  eligibleVendorCount: number
  eligibleTransactionCount: number
  payoutConfigured?: boolean
  nextSettlementAt: string | null
}

export interface FinancialReport {
  paymentRevenue: number | string
  bookingRevenue: number | string
  commission: number | string
  vendorPayable: number | string
  wallet: {
    pending: number | string
    available: number | string
    processing: number | string
    settled: number | string
  }
  settlement: number | string
  refund: number | string
  failedPayment: number | string
}

export interface PaymentWalletSettlementSettings {
  settlementMode: 'MANUAL' | 'AUTOMATIC'
  intervalValue: number
  intervalUnit: 'SECONDS' | 'MINUTES' | 'HOURS' | 'DAYS' | 'WEEKS' | 'MONTHS'
  minimumSettlementAmount: number | string
  autoSettlementEnabled: boolean
  nextSettlementAt: string | null
  sourceAccountNumber?: string | null
  sourceAccountConfigured?: boolean
  payoutMode?: 'IMPS' | 'NEFT' | 'RTGS' | 'UPI'
}

const unwrapData = <T>(response: { data?: { data?: T } }): T => {
  if (!response?.data || !('data' in response.data) || response.data.data === null || response.data.data === undefined) {
    throw new Error('The Payment & Wallet API returned an invalid response envelope.')
  }
  return response.data.data as T
}

const unwrapPageData = <T>(response: { data?: { data?: PaymentWalletPage<T> } }): PaymentWalletPage<T> => {
  const page = unwrapData<PaymentWalletPage<T>>(response)
  const rows = Array.isArray(page.data) ? page.data : page.items
  if (!Array.isArray(rows) || rows.some((row) => typeof row !== 'object' || row === null)) {
    throw new Error('The Payment & Wallet API returned an invalid transaction list.')
  }
  return page
}

const unwrapObjectData = <T extends object>(response: { data?: { data?: T } }): T => {
  const data = unwrapData<T>(response)
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('The Payment & Wallet API returned an invalid response.')
  }
  return data
}

export const paymentWalletService = {
  overview: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapData<PaymentOverview>(await apiClient.get('/admin/payment-wallet/overview', { params: filters, signal })),
  payments: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<PaymentWalletPayment>(await apiClient.get('/admin/payment-wallet/payments', { params: filters, signal })),
  payment: async (reference: string, signal?: AbortSignal) =>
    unwrapData<PaymentWalletPayment>(await apiClient.get(`/admin/payment-wallet/payments/${encodeURIComponent(reference)}`, { signal })),
  paymentTransactions: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<PaymentWalletPayment>(await apiClient.get('/admin/payment-wallet/transactions', { params: filters, signal })),
  refunds: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<RefundRecord>(await apiClient.get('/admin/payment-wallet/refunds', { params: filters, signal })),
  refund: async (reference: string, signal?: AbortSignal) =>
    unwrapData<RefundRecord>(await apiClient.get(`/admin/payment-wallet/refunds/${encodeURIComponent(reference)}`, { signal })),
  createRefund: async (payload: { paymentReference: string; amount?: number; reason: string; idempotencyKey: string }) =>
    unwrapData<RefundRecord>(await apiClient.post('/admin/payment-wallet/refunds', payload)),
  customerWallets: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<CustomerWallet>(await apiClient.get('/admin/payment-wallet/customer-wallets', { params: filters, signal })),
  customerWallet: async (customerId: string, signal?: AbortSignal) =>
    unwrapObjectData<CustomerWallet>(await apiClient.get(`/admin/payment-wallet/customer-wallets/${encodeURIComponent(customerId)}`, { signal })),
  customerWalletTransactions: async (customerId: string, filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<CustomerWalletTransaction>(await apiClient.get(`/admin/payment-wallet/customer-wallets/${encodeURIComponent(customerId)}/transactions`, { params: filters, signal })),
  walletOverview: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapObjectData<WalletOverview>(await apiClient.get('/admin/payment-wallet/wallet/overview', { params: filters, signal })),
  walletTransactions: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<WalletLedger>(await apiClient.get('/admin/payment-wallet/wallet/transactions', { params: filters, signal })),
  commission: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapData<Record<string, unknown>>(await apiClient.get('/admin/payment-wallet/commission', { params: filters, signal })),
  commissionTransactions: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<CommissionTransaction>(await apiClient.get('/admin/payment-wallet/commission/transactions', { params: filters, signal })),
  pendingSettlements: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<CommissionTransaction>(await apiClient.get('/admin/payment-wallet/settlements/pending', { params: filters, signal })),
  pendingSettlementSummary: async (signal?: AbortSignal) =>
    unwrapData<PendingSettlementSummary>(await apiClient.get('/admin/booking-finance/pending-settlement', { params: { page: 1, limit: 1 }, signal })),
  settlementHistory: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapPageData<SettlementHistoryItem>(await apiClient.get('/admin/payment-wallet/settlements/history', { params: filters, signal })),
  financialReport: async (filters: PaymentWalletFilters, signal?: AbortSignal) =>
    unwrapData<FinancialReport>(await apiClient.get('/admin/payment-wallet/reports', { params: filters, signal })),
  lookup: async (type: 'salons' | 'branches' | 'vendors' | 'customers', search: string, page: number, signal: AbortSignal, salonName?: string) =>
    unwrapData<{ data: PaymentWalletLookup[]; pagination: PaymentWalletPage<PaymentWalletLookup>['pagination'] }>(
      await apiClient.get(`/admin/payment-wallet/lookups/${type}`, {
        params: { search: search || undefined, page, limit: 10, salonName: salonName || undefined },
        signal,
      }),
    ),
  settlementSettings: async (signal?: AbortSignal) =>
    unwrapData<PaymentWalletSettlementSettings>(await apiClient.get('/admin/payment-wallet/settlements/settings', { signal })),
  updateSettlementSettings: async (payload: Record<string, unknown>) =>
    unwrapData<PaymentWalletSettlementSettings>(await apiClient.put('/admin/payment-wallet/settlements/settings', payload)),
  approveCommission: async (id: string) =>
    unwrapData<CommissionTransaction>(await apiClient.post(`/admin/payment-wallet/commission/transactions/${encodeURIComponent(id)}/approve`, {})),
  holdCommission: async (id: string) =>
    unwrapData<CommissionTransaction>(await apiClient.post(`/admin/payment-wallet/commission/transactions/${encodeURIComponent(id)}/hold`, {})),
  startSettlement: async (vendorId: string) =>
    unwrapData<Record<string, unknown>>(await apiClient.post(`/admin/payment-wallet/settlements/vendors/${encodeURIComponent(vendorId)}`, {})),
  processSettlement: async (id: string) =>
    unwrapData<Record<string, unknown>>(await apiClient.post(`/admin/payment-wallet/settlements/history/${encodeURIComponent(id)}/process`, {})),
  retrySettlement: async (id: string) =>
    unwrapData<Record<string, unknown>>(await apiClient.post(`/admin/payment-wallet/settlements/history/${encodeURIComponent(id)}/retry`, {})),
}
