import apiClient from '@/lib/api-client';

export type ExpensePaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'WALLET' | 'OTHER';
export type ExpenseCategory = { id: string; name: string; vendorId?: string | null; isActive: boolean };
export type ExpenseLocation = { id: string; name: string; parentId: string | null };
export type ExpenseRecord = {
  id: string;
  expenseDate: string;
  amount: string | number;
  paymentMethod: ExpensePaymentMethod;
  note?: string | null;
  description?: string | null;
  referenceNumber?: string | null;
  receiptUrl?: string | null;
  category: ExpenseCategory;
  salon: { id: string; name: string };
  branch?: { id: string; name: string } | null;
  creator?: { firstName: string; lastName?: string | null };
};
export type ExpenseFilters = {
  page?: number;
  limit?: number;
  search?: string;
  startDate?: string;
  endDate?: string;
  month?: number;
  year?: number;
  vendorId?: string;
  salonId?: string;
  branchId?: string;
  categoryId?: string;
  paymentMethod?: ExpensePaymentMethod;
  sortBy?: 'expenseDate' | 'amount' | 'createdAt' | 'category';
  sortOrder?: 'asc' | 'desc';
};
export type ExpensePage = {
  data: ExpenseRecord[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
  summary: { totalExpenses: number };
  filters: Record<string, unknown>;
};
export type ExpenseAnalytics = {
  totalExpenses: number;
  sales?: number;
  revenue?: number;
  profit: number;
  expenseCount: number;
  categoryBreakdown: Array<{ categoryId: string; name: string; amount: number; percentage: number }>;
  expenseTrend: Array<{ date: string; amount: number }>;
};
export type ExpensePayload = {
  expenseDate: string;
  amount: number;
  categoryId: string;
  paymentMethod: ExpensePaymentMethod;
  note?: string;
  description?: string;
  referenceNumber?: string;
  receiptUrl?: string;
  salonId: string;
  branchId?: string;
};

function responseData<T>(value: unknown): T {
  if (value && typeof value === 'object' && 'data' in value) return (value as { data: T }).data;
  return value as T;
}

const clean = (filters: ExpenseFilters) => Object.fromEntries(
  Object.entries(filters).filter(([, value]) => value !== undefined && value !== ''),
);

export const expensesService = {
  async getExpenses(filters: ExpenseFilters = {}) {
    const response = await apiClient.get<unknown>('/expenses', { params: clean(filters) });
    return responseData<ExpensePage>(response.data);
  },
  async getExpense(id: string) {
    const response = await apiClient.get<unknown>(`/expenses/${id}`);
    return responseData<ExpenseRecord>(response.data);
  },
  async createExpense(payload: ExpensePayload) {
    const response = await apiClient.post<unknown>('/expenses', payload);
    return responseData<ExpenseRecord>(response.data);
  },
  async updateExpense(id: string, payload: Partial<ExpensePayload>) {
    const response = await apiClient.patch<unknown>(`/expenses/${id}`, payload);
    return responseData<ExpenseRecord>(response.data);
  },
  async deleteExpense(id: string) {
    const response = await apiClient.delete<unknown>(`/expenses/${id}`);
    return responseData<ExpenseRecord>(response.data);
  },
  async getExpenseCategories(filters: Pick<ExpenseFilters, 'salonId' | 'branchId'> = {}) {
    const response = await apiClient.get<unknown>('/expenses/categories', { params: clean(filters) });
    return responseData<ExpenseCategory[]>(response.data);
  },
  async createExpenseCategory(name: string) {
    const response = await apiClient.post<unknown>('/expenses/categories', { name });
    return responseData<ExpenseCategory>(response.data);
  },
  async updateExpenseCategory(id: string, payload: Partial<Pick<ExpenseCategory, 'name' | 'isActive'>>) {
    const response = await apiClient.patch<unknown>(`/expenses/categories/${id}`, payload);
    return responseData<ExpenseCategory>(response.data);
  },
  async deleteExpenseCategory(id: string) {
    const response = await apiClient.delete<unknown>(`/expenses/categories/${id}`);
    return responseData<ExpenseCategory>(response.data);
  },
  async getExpenseOverview(filters: ExpenseFilters = {}) {
    const response = await apiClient.get<unknown>('/expenses/overview', { params: clean(filters) });
    return responseData<ExpenseAnalytics>(response.data);
  },
  async getExpenseFilters(filters: Pick<ExpenseFilters, 'salonId' | 'branchId'> = {}) {
    const response = await apiClient.get<unknown>('/expenses/filters', { params: clean(filters) });
    return responseData<{ salons: ExpenseLocation[]; branches: ExpenseLocation[] }>(response.data);
  },
  exportExpenses(filters: ExpenseFilters = {}) {
    return apiClient.get('/expenses/export', { params: clean(filters), responseType: 'blob' });
  },
};
