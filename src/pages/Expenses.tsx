import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { expensesService, type ExpenseCategory, type ExpenseFilters, type ExpensePaymentMethod, type ExpensePayload, type ExpenseRecord } from '@/services/expenses.service';
import { useLanguage } from '@/i18n/useLanguage';
import { usePermissionContext } from '@/components/PermissionGuard';
import { useBranchAccess } from '@/components/PermissionGuard';
import { reportsService } from '@/services/reports.service';
import { getExpenseCategoryTranslationKey } from '@/utils/expense-category';
import { useAuthStore } from '@/store/useAuthStore';

const currency = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
const todayDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const dateOnly = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const paymentKeys: Record<ExpensePaymentMethod, string> = {
  CASH: 'cash', UPI: 'upi', CARD: 'card', BANK_TRANSFER: 'bank_transfer', WALLET: 'wallet', OTHER: 'other',
};
const friendlyError = (error: unknown, fallback: string) => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status === 403 ? 'forbidden' : fallback;
};
const periodFilters = (period: string, month: number, year: number, startDate: string, endDate: string): Pick<ExpenseFilters, 'month' | 'year' | 'startDate' | 'endDate'> => {
  if (period === 'month') return { month, year };
  if (period === 'year') return { year };
  const today = new Date();
  const todayText = dateOnly(today);
  if (period === 'today') return { startDate: todayText, endDate: todayText };
  if (period === 'yesterday') {
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const value = dateOnly(yesterday);
    return { startDate: value, endDate: value };
  }
  if (period === 'this_week') {
    const monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    return { startDate: dateOnly(monday), endDate: todayText };
  }
  if (period === 'this_month') return { month: today.getMonth() + 1, year: today.getFullYear() };
  if (period === 'last_month') {
    const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    return { month: previous.getMonth() + 1, year: previous.getFullYear() };
  }
  return { startDate: startDate || undefined, endDate: endDate || undefined };
};

export default function Expenses() {
  const { t, language } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { hasPermission, hasModuleAccess } = usePermissionContext();
  const hasBranchAccess = hasModuleAccess('branches');
  const userId = useAuthStore((state) => state.user?.id);
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [year, setYear] = useState(new Date().getFullYear());
  const [period, setPeriod] = useState('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [salonId, setSalonId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<ExpenseRecord | null>(null);
  const [deleting, setDeleting] = useState<ExpenseRecord | null>(null);
  const [categoryDraft, setCategoryDraft] = useState('');
  const [categoryDelete, setCategoryDelete] = useState<ExpenseCategory | null>(null);

  const section = location.pathname.replace(/^\/expenses\/?/, '').split('/')[0] || 'overview';
  const formId = section !== 'new' && section !== 'list' && section !== 'categories' && section !== 'reports' && location.pathname.endsWith('/edit')
    ? location.pathname.split('/').at(-2)
    : undefined;
  const isForm = section === 'new' || Boolean(formId);
  const isCategories = section === 'categories';
  const isReports = section === 'reports';
  const isList = section === 'list';
  const params = useMemo<ExpenseFilters>(() => ({
    ...periodFilters(period, month, year, startDate, endDate),
    ...(salonId ? { salonId } : {}),
    ...(hasBranchAccess && branchId ? { branchId } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(paymentMethod ? { paymentMethod: paymentMethod as ExpensePaymentMethod } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
    page,
    limit: 10,
    sortBy: 'expenseDate',
    sortOrder: 'desc',
  }), [period, month, year, startDate, endDate, salonId, branchId, hasBranchAccess, categoryId, paymentMethod, debouncedSearch, page]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const locationQuery = useQuery({ queryKey: ['expense-filters', userId, salonId, hasBranchAccess ? branchId : ''], queryFn: () => expensesService.getExpenseFilters({ ...(salonId ? { salonId } : {}), ...(hasBranchAccess && branchId ? { branchId } : {}) }) });
  const categoryQuery = useQuery({ queryKey: ['expense-categories', userId, salonId, hasBranchAccess ? branchId : ''], queryFn: () => expensesService.getExpenseCategories({ ...(salonId ? { salonId } : {}), ...(hasBranchAccess && branchId ? { branchId } : {}) }) });
  const listQuery = useQuery({ queryKey: ['expenses-list', userId, params], queryFn: () => expensesService.getExpenses(params), enabled: !isForm && !isCategories && !isReports });
  const overviewQuery = useQuery({ queryKey: ['expenses-overview', userId, params], queryFn: () => expensesService.getExpenseOverview(params), enabled: !isForm && !isCategories && !isList });
  const reportParams = {
    ...(params.month ? { month: String(params.month) } : {}),
    ...(params.year ? { year: String(params.year) } : {}),
    ...(params.startDate ? { startDate: params.startDate } : {}),
    ...(params.endDate ? { endDate: params.endDate } : {}),
    ...(params.salonId ? { salonId: params.salonId } : {}),
    ...(hasBranchAccess && params.branchId ? { branchId: params.branchId } : {}),
  };
  const reportQuery = useQuery({ queryKey: ['reports-analytics', userId, 'expenses-view', reportParams], queryFn: () => reportsService.getReportsAnalytics(reportParams), enabled: isReports });
  const detailQuery = useQuery({ queryKey: ['expense', userId, formId], queryFn: () => expensesService.getExpense(formId!), enabled: Boolean(formId) });
  useEffect(() => {
    if (hasBranchAccess || !branchId) return;
    setBranchId('');
  }, [branchId, hasBranchAccess]);

  const invalidateExpenses = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['expenses-list'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['expenses-report'] }),
      queryClient.invalidateQueries({ queryKey: ['expense-categories'] }),
      queryClient.invalidateQueries({ queryKey: ['reports-analytics'] }),
      queryClient.invalidateQueries({ queryKey: ['expense-filters'] }),
    ]);
  };
  const deleteMutation = useMutation({
    mutationFn: (id: string) => expensesService.deleteExpense(id),
    onSuccess: async () => { toast.success(t('modules.expenses.deleted')); setDeleting(null); await invalidateExpenses(); },
    onError: () => toast.error(t('modules.expenses.save_error')),
  });
  const createCategoryMutation = useMutation({
    mutationFn: (name: string) => expensesService.createExpenseCategory(name),
    onSuccess: async () => { toast.success(t('modules.expenses.category_created')); setCategoryDraft(''); await invalidateExpenses(); },
    onError: () => toast.error(t('modules.expenses.save_error')),
  });
  const updateCategoryMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => expensesService.updateExpenseCategory(id, { name }),
    onSuccess: async () => { toast.success(t('modules.expenses.category_updated')); await invalidateExpenses(); },
    onError: () => toast.error(t('modules.expenses.save_error')),
  });
  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) => expensesService.deleteExpenseCategory(id),
    onSuccess: async () => { toast.success(t('modules.expenses.category_deleted')); setCategoryDelete(null); await invalidateExpenses(); },
    onError: () => toast.error(t('modules.expenses.save_error')),
  });

  const categories = categoryQuery.data || [];
  const salons = locationQuery.data?.salons || [];
  const branches = hasBranchAccess ? (locationQuery.data?.branches || []).filter((branch) => !salonId || branch.parentId === salonId) : [];
  const reportSummary = reportQuery.data?.summary && typeof reportQuery.data.summary === 'object' ? reportQuery.data.summary as Record<string, unknown> : {};
  const analytics = isReports ? {
    totalExpenses: Number(reportSummary.totalExpenses || 0),
    revenue: Number(reportSummary.revenue || 0),
    profit: Number(reportSummary.profit || 0),
    categoryBreakdown: Array.isArray(reportQuery.data?.categoryBreakdown) ? reportQuery.data.categoryBreakdown as Array<{ categoryId: string; name: string; amount: number; percentage: number }> : [],
    expenseTrend: Array.isArray(reportQuery.data?.expenseTrend) ? reportQuery.data.expenseTrend as Array<{ date: string; amount: number }> : [],
  } : overviewQuery.data;
  const records = listQuery.data?.data || [];
  const pagination = listQuery.data?.pagination;
  const canCreate = hasPermission('expenses.create');
  const canUpdate = hasPermission('expenses.update');
  const canDelete = hasPermission('expenses.delete');
  const years = Array.from({ length: 7 }, (_, index) => new Date().getFullYear() - 5 + index);
  const monthNames = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', { month: 'long' }).format(new Date(2020, index, 1)));

  const labelCategory = (name: string) => {
    const key = getExpenseCategoryTranslationKey(name);
    return key ? t(`modules.expenses.${key}`) : name;
  };
  const labelPayment = (value: ExpensePaymentMethod) => t(`modules.expenses.${paymentKeys[value]}`);
  const changeScope = (nextSalonId: string) => {
    setSalonId(nextSalonId === 'all' ? '' : nextSalonId);
    setBranchId('');
    setPage(1);
  };
  const downloadCsv = async () => {
    try {
      const response = await expensesService.exportExpenses(params);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'expenses.csv';
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error(t('modules.expenses.load_error'));
    }
  };

  if (isForm) {
    return <ExpenseForm
      key={formId || 'new'}
      expenseId={formId}
      detail={detailQuery.data}
      loading={detailQuery.isLoading}
      detailError={detailQuery.isError}
      categories={categories}
      salons={salons}
      branches={branches}
      categoryLoading={categoryQuery.isLoading}
      salonsLoading={locationQuery.isLoading}
      onCancel={() => navigate('/expenses/list')}
      onSaved={async (editing) => {
        toast.success(t(editing ? 'modules.expenses.updated' : 'modules.expenses.created'));
        await invalidateExpenses();
        navigate('/expenses/list');
      }}
    />;
  }

  return <main className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
      <div>
        <h1 className="text-3xl font-bold">{isCategories ? t('modules.expenses.category') : isReports ? t('modules.expenses.expense_trend') : t('modules.expenses.title')}</h1>
        <p className="mt-2 text-muted-foreground">{isReports ? t('modules.expenses.report_description') : t('modules.expenses.description')}</p>
        {!isReports && <p className="mt-1 text-sm text-muted-foreground">{t('modules.expenses.management_description')}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => void downloadCsv()} disabled={listQuery.isFetching}><Download className="mr-2 h-4 w-4" />{t('modules.expenses.export')}</Button>
        {canCreate && !isCategories && !isReports && <Button onClick={() => navigate('/expenses/new')}><Plus className="mr-2 h-4 w-4" />{t('modules.expenses.add')}</Button>}
      </div>
    </header>

    <nav className="flex flex-wrap gap-2 border-b pb-3">
      {[
        ['/expenses', t('modules.expenses.overview')],
        ['/expenses/list', t('modules.expenses.list')],
        ...(hasPermission('expenses.categories.view') ? [['/expenses/categories', t('modules.expenses.category')]] : []),
        ...(hasPermission('expenses.reports.view') ? [['/expenses/reports', t('modules.expenses.expense_trend')]] : []),
      ].map(([path, label]) => <Button key={path} asChild size="sm" variant={location.pathname === path ? 'default' : 'ghost'}><Link to={path}>{label}</Link></Button>)}
    </nav>

    {!isCategories && <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <div className="space-y-1"><Label>{t('modules.expenses.date_range')}</Label><Select value={period} onValueChange={(value) => { setPeriod(value); setPage(1); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
        {['month', 'year', 'today', 'yesterday', 'this_week', 'this_month', 'last_month', 'custom'].map((value) => <SelectItem key={value} value={value}>{t(`modules.expenses.${value === 'custom' ? 'date_range' : value}`)}</SelectItem>)}
      </SelectContent></Select></div>
      {period === 'month' && <div className="space-y-1"><Label>{t('modules.expenses.month')}</Label><Select value={String(month)} onValueChange={(value) => { setMonth(Number(value)); setPage(1); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{monthNames.map((name, index) => <SelectItem key={name} value={String(index + 1)}>{name}</SelectItem>)}</SelectContent></Select></div>}
      {(period === 'month' || period === 'year') && <div className="space-y-1"><Label>{t('modules.expenses.year')}</Label><Select value={String(year)} onValueChange={(value) => { setYear(Number(value)); setPage(1); }}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{years.map((value) => <SelectItem key={value} value={String(value)}>{value}</SelectItem>)}</SelectContent></Select></div>}
      {period === 'custom' && <div className="space-y-1"><Label>{t('modules.expenses.date')}</Label><Input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setPage(1); }} /></div>}
      {period === 'custom' && <div className="space-y-1"><Label>{t('modules.expenses.date_range')}</Label><Input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setPage(1); }} /></div>}
      {salons.length > 1 && <div className="space-y-1"><Label>{t('modules.expenses.salon')}</Label><Select value={salonId || 'all'} onValueChange={changeScope}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">{t('modules.expenses.salon')}</SelectItem>{salons.map((salon) => <SelectItem key={salon.id} value={salon.id}>{salon.name}</SelectItem>)}</SelectContent></Select></div>}
      {hasBranchAccess && branches.length > 0 && <div className="space-y-1"><Label>{t('modules.expenses.branch')}</Label><Select value={branchId || 'all'} onValueChange={(value) => { setBranchId(value === 'all' ? '' : value); setPage(1); }}><SelectTrigger><SelectValue placeholder={t('modules.expenses.select_branch')} /></SelectTrigger><SelectContent><SelectItem value="all">{t('modules.expenses.branch')}</SelectItem>{branches.map((branch) => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>)}</SelectContent></Select></div>}
    </section>}

    {isCategories ? <section className="space-y-4">
      {hasPermission('expenses.categories.create') && <form className="flex max-w-lg gap-2" onSubmit={(event) => { event.preventDefault(); if (categoryDraft.trim()) createCategoryMutation.mutate(categoryDraft.trim()); }}>
        <Input value={categoryDraft} onChange={(event) => setCategoryDraft(event.target.value)} placeholder={t('modules.expenses.category_name_placeholder')} aria-label={t('modules.expenses.category_name')} />
        <Button disabled={!categoryDraft.trim() || createCategoryMutation.isPending}>{t('modules.expenses.add_category')}</Button>
      </form>}
      {categoryQuery.isLoading ? <LoadingMessage text={t('modules.expenses.loading_categories')} /> : categoryQuery.isError ? <ErrorMessage text={t('modules.expenses.categories_error')} /> : categories.length ? <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-3 text-left">{t('modules.expenses.category')}</th><th className="p-3 text-right">{t('modules.expenses.actions')}</th></tr></thead><tbody>{categories.map((category) => <CategoryRow key={category.id} category={category} label={labelCategory(category.name)} canUpdate={hasPermission('expenses.categories.update')} canDelete={hasPermission('expenses.categories.delete')} onSave={(name) => updateCategoryMutation.mutate({ id: category.id, name })} onDelete={() => setCategoryDelete(category)} t={t} />)}</tbody></table></div> : <EmptyMessage text={t('modules.expenses.no_categories')} />}
    </section> : null}

    {!isCategories && isReports && (reportQuery.isLoading ? <LoadingMessage text={t('modules.expenses.loading')} /> : reportQuery.isError ? <ErrorMessage text={t('modules.expenses.load_error')} /> : <div className="space-y-5">
      <SummaryCards analytics={analytics} t={t} />
      <div className="grid gap-5 xl:grid-cols-2"><CategoryChart rows={analytics?.categoryBreakdown || []} labelCategory={labelCategory} t={t} /><TrendChart rows={analytics?.expenseTrend || []} title={t('modules.expenses.expense_trend')} t={t} /></div>
    </div>)}

    {!isCategories && !isReports && !isList && (overviewQuery.isLoading ? <LoadingMessage text={t('modules.expenses.loading')} /> : overviewQuery.isError ? <ErrorMessage text={t('modules.expenses.load_error')} /> : <div className="space-y-5">
      <SummaryCards analytics={analytics} t={t} />
      <div className="grid gap-5 xl:grid-cols-2"><CategoryChart rows={analytics?.categoryBreakdown || []} labelCategory={labelCategory} t={t} /><TrendChart rows={analytics?.expenseTrend || []} title={t('modules.expenses.expense_trend')} t={t} /></div>
    </div>)}

    {!isCategories && !isReports && <section className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><h2 className="text-xl font-semibold">{t('modules.expenses.list')} {pagination ? `(${pagination.total})` : ''}</h2><div className="relative w-full sm:max-w-sm"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input className="pl-9" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder={t('modules.expenses.search')} /></div></div>
      <div className="grid gap-3 sm:grid-cols-2"><Select value={categoryId || 'all'} onValueChange={(value) => { setCategoryId(value === 'all' ? '' : value); setPage(1); }}><SelectTrigger><SelectValue placeholder={t('modules.expenses.all_categories')} /></SelectTrigger><SelectContent><SelectItem value="all">{t('modules.expenses.all_categories')}</SelectItem>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{labelCategory(category.name)}</SelectItem>)}</SelectContent></Select><Select value={paymentMethod || 'all'} onValueChange={(value) => { setPaymentMethod(value === 'all' ? '' : value); setPage(1); }}><SelectTrigger><SelectValue placeholder={t('modules.expenses.all_payment_methods')} /></SelectTrigger><SelectContent><SelectItem value="all">{t('modules.expenses.all_payment_methods')}</SelectItem>{(Object.keys(paymentKeys) as ExpensePaymentMethod[]).map((method) => <SelectItem key={method} value={method}>{labelPayment(method)}</SelectItem>)}</SelectContent></Select></div>
      {listQuery.isLoading ? <LoadingMessage text={t('modules.expenses.loading')} /> : listQuery.isError ? <ErrorMessage
        text={friendlyError(listQuery.error, 'modules.expenses.load_error') === 'forbidden' ? t('modules.expenses.permission_error') : t('modules.expenses.load_error')}
        retryLabel={t('modules.expenses.retry')}
        retrying={listQuery.isFetching}
        onRetry={() => { void listQuery.refetch(); }}
      /> : records.length ? <div className="overflow-x-auto rounded-xl border bg-card"><table className="w-full text-sm"><thead className="bg-muted/50"><tr><th className="p-3 text-left">{t('modules.expenses.category')}</th><th className="p-3 text-left">{t('modules.expenses.date')}</th><th className="p-3 text-left">{t('modules.expenses.payment_method')}</th><th className="p-3 text-left">{t('modules.expenses.note')}</th><th className="p-3 text-right">{t('modules.expenses.amount')}</th><th className="p-3 text-right">{t('modules.expenses.actions')}</th></tr></thead><tbody>{records.map((expense) => <tr key={expense.id} className="border-t"><td className="p-3 font-medium">{labelCategory(expense.category.name)}</td><td className="p-3">{new Date(`${expense.expenseDate.slice(0, 10)}T00:00:00`).toLocaleDateString()}</td><td className="p-3">{labelPayment(expense.paymentMethod)}</td><td className="max-w-xs truncate p-3">{expense.note || '—'}</td><td className="p-3 text-right font-medium">{currency.format(Number(expense.amount))}</td><td className="p-3"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setSelected(expense)}>{t('modules.expenses.view')}</Button>{canUpdate && <Button size="sm" variant="ghost" onClick={() => navigate(`/expenses/${expense.id}/edit`)}>{t('modules.expenses.edit')}</Button>}{canDelete && <Button size="sm" variant="ghost" onClick={() => setDeleting(expense)} aria-label={t('modules.expenses.delete')}><Trash2 className="h-4 w-4" /></Button>}</div></td></tr>)}</tbody></table><div className="flex items-center justify-between border-t p-3 text-sm"><span>{t('modules.expenses.page_of', { page: pagination?.page || 1, pages: Math.max(pagination?.totalPages || 1, 1) })}</span><div className="flex gap-2"><Button variant="outline" size="sm" disabled={(pagination?.page || 1) <= 1} onClick={() => setPage((value) => value - 1)}>{t('modules.expenses.previous')}</Button><Button variant="outline" size="sm" disabled={(pagination?.page || 1) >= (pagination?.totalPages || 1)} onClick={() => setPage((value) => value + 1)}>{t('modules.expenses.next')}</Button></div></div></div> : <EmptyMessage text={search || categoryId || paymentMethod ? t('modules.expenses.no_matching_expenses') : t('modules.expenses.no_expenses')} />}
    </section>}

    <Dialog open={Boolean(selected)} onOpenChange={(open) => !open && setSelected(null)}><DialogContent><DialogHeader><DialogTitle>{selected ? labelCategory(selected.category.name) : ''}</DialogTitle><DialogDescription>{selected ? new Date(`${selected.expenseDate.slice(0, 10)}T00:00:00`).toLocaleDateString() : ''}</DialogDescription></DialogHeader>{selected && <div className="space-y-2 text-sm"><p><strong>{t('modules.expenses.amount')}:</strong> {currency.format(Number(selected.amount))}</p><p><strong>{t('modules.expenses.payment_method')}:</strong> {labelPayment(selected.paymentMethod)}</p><p><strong>{t('modules.expenses.note')}:</strong> {selected.note || '—'}</p><p><strong>{t('modules.expenses.salon')}:</strong> {selected.salon.name}</p>{hasBranchAccess && selected.branch && <p><strong>{t('modules.expenses.branch')}:</strong> {selected.branch.name}</p>}</div>}</DialogContent></Dialog>
    <AlertDialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('modules.expenses.delete')}</AlertDialogTitle><AlertDialogDescription>{t('modules.expenses.delete_confirm')}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{t('modules.expenses.cancel')}</AlertDialogCancel><AlertDialogAction onClick={() => deleting && deleteMutation.mutate(deleting.id)}>{t('modules.expenses.delete')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
    <AlertDialog open={Boolean(categoryDelete)} onOpenChange={(open) => !open && setCategoryDelete(null)}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('modules.expenses.delete')}</AlertDialogTitle><AlertDialogDescription>{t('modules.expenses.category_delete_confirm')}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{t('modules.expenses.cancel')}</AlertDialogCancel><AlertDialogAction onClick={() => categoryDelete && deleteCategoryMutation.mutate(categoryDelete.id)}>{t('modules.expenses.delete')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </main>;
}

function ExpenseForm({ expenseId, detail, loading, detailError, categories, salons, branches, categoryLoading, salonsLoading, onCancel, onSaved }: {
  expenseId?: string;
  detail?: ExpenseRecord;
  loading: boolean;
  detailError: boolean;
  categories: ExpenseCategory[];
  salons: Array<{ id: string; name: string; parentId: string | null }>;
  branches: Array<{ id: string; name: string; parentId: string | null }>;
  categoryLoading: boolean;
  salonsLoading: boolean;
  onCancel: () => void;
  onSaved: (editing: boolean) => Promise<void>;
}) {
  const { t } = useLanguage();
  const { hasAccess: hasBranchAccess } = useBranchAccess();
  const queryClient = useQueryClient();
  const [expenseDate, setExpenseDate] = useState(todayDate());
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [note, setNote] = useState('');
  const [description, setDescription] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [receiptUrl, setReceiptUrl] = useState('');
  const [salonId, setSalonId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [validation, setValidation] = useState('');
  const saving = useMutation({
    mutationFn: (payload: ExpensePayload) => expenseId ? expensesService.updateExpense(expenseId, payload) : expensesService.createExpense(payload),
    onSuccess: async () => {
      await Promise.all([queryClient.invalidateQueries({ queryKey: ['expenses-list'] }), queryClient.invalidateQueries({ queryKey: ['expenses-overview'] }), queryClient.invalidateQueries({ queryKey: ['expenses-report'] }), queryClient.invalidateQueries({ queryKey: ['reports-analytics'] })]);
      await onSaved(Boolean(expenseId));
    },
    onError: () => toast.error(t('modules.expenses.save_error')),
  });
  useEffect(() => {
    if (!detail) return;
    setExpenseDate(detail.expenseDate.slice(0, 10));
    setAmount(String(detail.amount));
    setCategoryId(detail.category.id);
    setPaymentMethod(detail.paymentMethod);
    setNote(detail.note || '');
    setDescription(detail.description || '');
    setReferenceNumber(detail.referenceNumber || '');
    setReceiptUrl(detail.receiptUrl || '');
    setSalonId(detail.salon.id);
    setBranchId(detail.branch?.id || '');
  }, [detail]);
  useEffect(() => {
    if (!expenseId && !salonId && salons.length === 1) setSalonId(salons[0].id);
  }, [expenseId, salonId, salons]);
  const { hasPermission } = usePermissionContext();
  const categoryLabel = (name: string) => {
    const key = getExpenseCategoryTranslationKey(name);
    return key ? t(`modules.expenses.${key}`) : name;
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const amountNumber = Number(amount);
    if (!amount.trim() || !Number.isFinite(amountNumber) || amountNumber <= 0 || Number(amountNumber.toFixed(2)) !== amountNumber) return setValidation(t('modules.expenses.invalid_amount'));
    if (!expenseDate) return setValidation(t('modules.expenses.date_required'));
    if (!categoryId) return setValidation(t('modules.expenses.category_required'));
    if (!paymentMethod) return setValidation(t('modules.expenses.payment_method_required'));
    if (!salonId) return setValidation(t('modules.expenses.salon_required'));
    setValidation('');
    saving.mutate({
      expenseDate,
      amount: amountNumber,
      categoryId,
      paymentMethod: paymentMethod as ExpensePaymentMethod,
      note,
      description,
      referenceNumber,
      receiptUrl,
      salonId,
      ...(hasBranchAccess && branchId ? { branchId } : {}),
    });
  };
  const categoryOptions = categories.map((category) => <SelectItem key={category.id} value={category.id}>{categoryLabel(category.name)}</SelectItem>);
  const permittedEdit = !expenseId || hasPermission('expenses.update');

  if (loading) return <main className="mx-auto max-w-3xl p-6"><LoadingMessage text={t('modules.expenses.loading')} /></main>;
  if (detailError) return <main className="mx-auto max-w-3xl p-6"><ErrorMessage text={t('modules.expenses.load_error')} /></main>;

  return <main className="mx-auto max-w-3xl space-y-5 p-4 md:p-8">
    <header><h1 className="text-3xl font-bold">{t(expenseId ? 'modules.expenses.edit' : 'modules.expenses.new_expense')}</h1><p className="mt-2 text-sm text-muted-foreground">{t('modules.expenses.management_description')}</p></header>
    <form onSubmit={submit} className="space-y-5 rounded-xl border bg-card p-5">
      {validation && <p role="alert" className="text-sm text-destructive">{validation}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('modules.expenses.date')}><Input required type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} /></Field>
        <Field label={t('modules.expenses.amount')}><Input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" /></Field>
        <Field label={t('modules.expenses.category')}><Select value={categoryId} onValueChange={setCategoryId} disabled={categoryLoading}><SelectTrigger><SelectValue placeholder={t('modules.expenses.select_category')} /></SelectTrigger><SelectContent>{categoryOptions}</SelectContent></Select></Field>
        <Field label={t('modules.expenses.payment_method')}><Select value={paymentMethod} onValueChange={setPaymentMethod}><SelectTrigger><SelectValue placeholder={t('modules.expenses.select_payment_method')} /></SelectTrigger><SelectContent>{(Object.keys(paymentKeys) as ExpensePaymentMethod[]).map((method) => <SelectItem key={method} value={method}>{t(`modules.expenses.${paymentKeys[method]}`)}</SelectItem>)}</SelectContent></Select></Field>
        <Field label={t('modules.expenses.salon')}><Select value={salonId} onValueChange={(value) => { setSalonId(value); setBranchId(''); }} disabled={salonsLoading || Boolean(expenseId)}><SelectTrigger><SelectValue placeholder={t('modules.expenses.select_salon')} /></SelectTrigger><SelectContent>{salons.map((salon) => <SelectItem key={salon.id} value={salon.id}>{salon.name}</SelectItem>)}</SelectContent></Select></Field>
        {hasBranchAccess && <Field label={t('modules.expenses.branch')}><Select value={branchId || 'none'} onValueChange={(value) => setBranchId(value === 'none' ? '' : value)} disabled={!salonId || Boolean(expenseId)}><SelectTrigger><SelectValue placeholder={t('modules.expenses.select_branch')} /></SelectTrigger><SelectContent><SelectItem value="none">{t('modules.expenses.select_branch')}</SelectItem>{branches.filter((branch) => branch.parentId === salonId).map((branch) => <SelectItem key={branch.id} value={branch.id}>{branch.name}</SelectItem>)}</SelectContent></Select></Field>}
      </div>
      <Field label={t('modules.expenses.note')}><Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder={t('modules.expenses.note_placeholder')} maxLength={500} /></Field>
      <Field label={t('modules.expenses.description_label')}><Textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label={t('modules.expenses.reference_number')}><Input value={referenceNumber} onChange={(event) => setReferenceNumber(event.target.value)} maxLength={100} /></Field><Field label={t('modules.expenses.receipt_url')}><Input type="url" value={receiptUrl} onChange={(event) => setReceiptUrl(event.target.value)} maxLength={2048} /></Field></div>
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>{t('modules.expenses.cancel')}</Button><Button type="submit" disabled={saving.isPending || !permittedEdit}>{t('modules.expenses.save')}</Button></div>
    </form>
  </main>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}</div>;
}

function SummaryCards({ analytics, t }: { analytics?: { totalExpenses: number; sales?: number; revenue?: number; profit: number }; t: (key: string) => string }) {
  return <div className="grid gap-3 sm:grid-cols-3">
    <Metric title={t('modules.expenses.total_expenses')} value={analytics ? currency.format(analytics.totalExpenses) : '—'} />
    <Metric title={t('modules.expenses.sales')} value={analytics ? currency.format(analytics.sales ?? analytics.revenue ?? 0) : '—'} />
    <Metric title={t('modules.expenses.profit')} value={analytics ? currency.format(analytics.profit) : '—'} />
  </div>;
}

function Metric({ title, value }: { title: string; value: string }) {
  return <Card><CardContent className="p-5"><p className="text-sm font-medium text-muted-foreground">{title}</p><p className="mt-3 text-2xl font-bold">{value}</p></CardContent></Card>;
}

function CategoryChart({ rows, labelCategory, t }: { rows: Array<{ categoryId: string; name: string; amount: number; percentage: number }>; labelCategory: (name: string) => string; t: (key: string) => string }) {
  const palette = ['#0f766e', '#f59e0b', '#3b82f6', '#a855f7', '#ef4444', '#14b8a6', '#f97316', '#64748b'];
  let cursor = 0;
  const stops = rows.map((row, index) => {
    const start = cursor;
    cursor += row.percentage;
    return `${palette[index % palette.length]} ${start}% ${cursor}%`;
  });
  const gradient = rows.length && cursor ? `conic-gradient(${stops.join(', ')})` : 'conic-gradient(#e5e7eb 0% 100%)';
  return <Card><CardContent className="space-y-4 p-5"><h2 className="font-semibold">{t('modules.expenses.category_breakdown')}</h2>{rows.length ? <div className="flex flex-wrap items-center gap-6"><div className="relative h-44 w-44 rounded-full" style={{ background: gradient }}><div className="absolute inset-7 rounded-full bg-card" /></div><div className="min-w-48 flex-1 space-y-2">{rows.map((row, index) => <div key={row.categoryId} className="flex justify-between gap-4 text-sm"><span className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: palette[index % palette.length] }} />{labelCategory(row.name)}</span><span className="whitespace-nowrap font-medium">{currency.format(row.amount)} · {row.percentage.toFixed(1)}%</span></div>)}</div></div> : <EmptyMessage text={t('modules.expenses.no_expenses')} />}</CardContent></Card>;
}

function TrendChart({ rows, title, t }: { rows: Array<{ date: string; amount: number }>; title: string; t: (key: string) => string }) {
  const maximum = Math.max(...rows.map((row) => row.amount), 1);
  return <Card><CardContent className="space-y-4 p-5"><h2 className="font-semibold">{title}</h2>{rows.length ? <div className="space-y-3">{rows.map((row) => <div key={row.date}><div className="mb-1 flex justify-between text-xs"><span>{new Date(`${row.date}T00:00:00`).toLocaleDateString()}</span><span>{currency.format(row.amount)}</span></div><div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${Math.max(2, row.amount / maximum * 100)}%` }} /></div></div>)}</div> : <EmptyMessage text={t('modules.expenses.no_expenses')} />}</CardContent></Card>;
}

function CategoryRow({ category, label, canUpdate, canDelete, onSave, onDelete, t }: { category: ExpenseCategory; label: string; canUpdate: boolean; canDelete: boolean; onSave: (name: string) => void; onDelete: () => void; t: (key: string) => string }) {
  const [name, setName] = useState(category.name);
  return <tr className="border-t"><td className="p-3">{canUpdate ? <Input value={name} onChange={(event) => setName(event.target.value)} aria-label={t('modules.expenses.category_name')} /> : label}</td><td className="p-3"><div className="flex justify-end gap-2">{canUpdate && <Button size="sm" variant="outline" onClick={() => onSave(name.trim())} disabled={!name.trim() || name === category.name}>{t('modules.expenses.save')}</Button>}{canDelete && <Button size="sm" variant="ghost" onClick={onDelete} aria-label={t('modules.expenses.delete')}><Trash2 className="h-4 w-4" /></Button>}</div></td></tr>;
}

function LoadingMessage({ text }: { text: string }) {
  return <div role="status" className="rounded-xl border p-8 text-center text-sm text-muted-foreground"><RefreshCw className="mx-auto mb-2 h-5 w-5 animate-spin" />{text}</div>;
}

function ErrorMessage({ text, retryLabel, retrying, onRetry }: { text: string; retryLabel?: string; retrying?: boolean; onRetry?: () => void }) {
  return <div role="alert" className="flex flex-wrap items-center justify-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5 text-sm text-destructive">
    <span>{text}</span>
    {onRetry && retryLabel && <Button type="button" size="sm" variant="outline" onClick={onRetry} disabled={retrying}><RefreshCw className={`mr-2 h-4 w-4${retrying ? ' animate-spin' : ''}`} />{retryLabel}</Button>}
  </div>;
}

function EmptyMessage({ text }: { text: string }) {
  return <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{text}</p>;
}
