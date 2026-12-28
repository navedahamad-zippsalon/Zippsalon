import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Loader2, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { bookingInventoryService } from '@/services/booking-inventory.service'
import { bookingService } from '@/services/booking.service'
import { inventoryReportService } from '@/services/inventory-report.service'
import type { BookingInventoryProduct, InventoryConsumptionUnit } from '@/services/booking-inventory.service'

interface CompletionError {
  response?: {
    status?: number
    data?: { code?: string; message?: string }
  }
}

interface ExtraConsumptionDraft {
  rowKey: string
  inventoryProductId: string
  stockId: string
  variantId: string
  productName: string
  availableStock: number
  stockUnit: InventoryConsumptionUnit
  availableByUnit: BookingInventoryProduct['availableByUnit']
  quantity: number
  unit: InventoryConsumptionUnit
  reason: string
}

const unitLabels: Record<InventoryConsumptionUnit, string> = {
  MG: 'mg', G: 'g', GRAM: 'g', KG: 'kg', ML: 'ml', L: 'L', LITRE: 'L',
  PIECE: 'pcs', PCS: 'pcs', NOS: 'nos', UNIT: 'quantity', PACK: 'pack',
  PACKET: 'packet', BOX: 'box', BOTTLE: 'bottle', TUBE: 'tube', SET: 'set',
  CUSTOM: 'custom', INCH: 'inch', FOOT: 'foot', METRE: 'metre',
}

const keyForStock = (bookingId: string) => `zippsalon:inventory-extra:${bookingId}`
const displayQuantity = (value: number) => Number(value || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })

const stockUnitKey = (stockId: string, unit: string) => `${stockId}:${unit.toUpperCase()}`

const quantityInStockUnit = (
  product: BookingInventoryProduct,
  unit: string,
  quantity: number,
) => {
  const sourceUnit = unit.toUpperCase() as InventoryConsumptionUnit
  const stockUnit = product.stockUnit.toUpperCase() as InventoryConsumptionUnit
  if (sourceUnit === stockUnit) return quantity
  const availableInSourceUnit = product.availableByUnit[sourceUnit]
  if (!product.availableStock || !availableInSourceUnit) return undefined
  return quantity * product.availableStock / availableInSourceUnit
}

export default function BookingCompletionModal({
  bookingId,
  salonId,
  branchId,
  services,
  open,
  onOpenChange,
  onCompleted,
}: {
  bookingId: string
  salonId?: string
  branchId?: string
  services: Array<{ serviceId: string; name: string; quantity?: number }>
  open: boolean
  onOpenChange: (open: boolean) => void
  onCompleted: (booking: Record<string, unknown>) => void
}) {
  const queryClient = useQueryClient()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [productPickerOpen, setProductPickerOpen] = useState(false)
  const [extraSectionState, setExtraSectionState] = useState({ bookingId, open: false })
  const [submissionState, setSubmissionState] = useState<{ bookingId: string; locked: boolean } | null>(null)
  const [categoryId, setCategoryId] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [selectedProductId, setSelectedProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [selectedUnit, setSelectedUnit] = useState<InventoryConsumptionUnit | ''>('')
  const [reason, setReason] = useState('')
  const [extraItemsState, setExtraItemsState] = useState<{ bookingId: string; items: ExtraConsumptionDraft[] }>({ bookingId, items: [] })
  const submissionLock = useRef(false)
  const idempotencyKeyRef = useRef<{ bookingId: string; key: string } | null>(null)
  const { hasMenuAccess, hasPermission, isLoading: permissionsLoading } = usePermissionContext()
  const inventoryEnabled = hasMenuAccess('/inventory') || hasMenuAccess('inventory')
  const canAdjustConsumption = inventoryEnabled && hasPermission('inventory.edit')
  const canSelectProducts = canAdjustConsumption && hasPermission('inventory.view')

  const consumptionQuery = useQuery({
    queryKey: ['booking-inventory-consumption', bookingId],
    queryFn: ({ signal }) => bookingInventoryService.getConsumption(bookingId, signal),
    enabled: open && Boolean(bookingId) && !permissionsLoading && inventoryEnabled,
    retry: 1,
  })
  const estimateQuery = useQuery({
    queryKey: ['booking-inventory-estimate', bookingId],
    queryFn: ({ signal }) => bookingInventoryService.getEstimate(bookingId, signal),
    enabled: open && Boolean(bookingId) && !permissionsLoading && inventoryEnabled,
    retry: 1,
  })
  const productsQuery = useQuery({
    queryKey: ['booking-extra-inventory-products', bookingId],
    queryFn: ({ signal }) => bookingInventoryService.getProducts(bookingId, undefined, signal),
    enabled: open && canSelectProducts && Boolean(bookingId),
    retry: 1,
  })
  const stagedExtrasQuery = useQuery({
    queryKey: ['booking-staged-extra-consumption', bookingId],
    queryFn: ({ signal }) => inventoryReportService.getExtraConsumptions({ bookingId, page: 1, limit: 100 }, signal),
    enabled: open && Boolean(bookingId) && canAdjustConsumption,
    retry: 1,
  })
  const allProducts = useMemo(() => productsQuery.data || [], [productsQuery.data])
  const categories = useMemo(() => [...new Map(allProducts.map((product) => [
    product.categoryId,
    { id: product.categoryId, name: product.categoryName },
  ])).values()].filter((category) => category.id && category.name), [allProducts])
  const products = useMemo(() => allProducts.filter((product) =>
    (!categoryId || product.categoryId === categoryId)
    && `${product.productName} ${product.variantName}`.toLowerCase().includes(productSearch.trim().toLowerCase()),
  ), [allProducts, categoryId, productSearch])
  const selectedProduct = allProducts.find((product) => product.stockId === selectedProductId)
  const defaultUsageForSelectedProduct = selectedProduct && selectedUnit
    ? (consumptionQuery.data?.defaults || []).filter((item) => item.stockId === selectedProduct.stockId)
      .reduce((sum, item) => sum + (quantityInStockUnit(selectedProduct, item.unit || selectedProduct.stockUnit, Number(item.requiredQuantity || 0)) || 0), 0)
    : 0
  const selectedStock = selectedProduct && selectedUnit
    ? Math.max(
      Number(selectedProduct.availableByUnit[selectedUnit] ?? 0)
        - (selectedProduct.availableStock
          ? defaultUsageForSelectedProduct * Number(selectedProduct.availableByUnit[selectedUnit] ?? 0) / selectedProduct.availableStock
          : defaultUsageForSelectedProduct),
      0,
    )
    : 0

  const storageKey = keyForStock(bookingId)
  const storedIdempotencyKey = sessionStorage.getItem(storageKey)
  const matchingStagedItems = useMemo(() => (stagedExtrasQuery.data?.items || [])
    .filter((entry) => entry.idempotencyKey === storedIdempotencyKey)
    .sort((left, right) => Number(left.entryIndex || 0) - Number(right.entryIndex || 0)), [stagedExtrasQuery.data, storedIdempotencyKey])
  const restoredExtraItems = useMemo(() => matchingStagedItems.map((entry, index) => {
    const stock = entry.stock && typeof entry.stock === 'object' ? entry.stock as Record<string, unknown> : {}
    const variant = stock.variant && typeof stock.variant === 'object' ? stock.variant as Record<string, unknown> : {}
    const product = variant.product && typeof variant.product === 'object' ? variant.product as Record<string, unknown> : {}
    const unit = String(entry.unit || 'PIECE').toUpperCase() as InventoryConsumptionUnit
    const stockId = String(stock.id || '')
    const availableProduct = productsQuery.data?.find((item) => item.stockId === stockId)
    return {
      rowKey: String(entry.id || index),
      inventoryProductId: String(product.id || ''),
      stockId,
      variantId: String(variant.id || ''),
      productName: String(product.name || 'Inventory product'),
      availableStock: availableProduct?.availableStock ?? Math.max(Number(stock.quantity || 0) - Number(stock.reservedQuantity || 0), 0),
      stockUnit: String(availableProduct?.stockUnit || variant.stockUnit || unit).toUpperCase() as InventoryConsumptionUnit,
      availableByUnit: availableProduct?.availableByUnit || {},
      quantity: Number(entry.quantity || 0),
      unit,
      reason: String(entry.reason || ''),
    }
  }).filter((entry) => entry.inventoryProductId && entry.stockId && entry.variantId), [matchingStagedItems, productsQuery.data])
  const extraItems = extraItemsState.bookingId === bookingId ? extraItemsState.items : restoredExtraItems
  const setExtraItems = (next: ExtraConsumptionDraft[] | ((current: ExtraConsumptionDraft[]) => ExtraConsumptionDraft[])) => {
    setExtraItemsState((current) => {
      const currentItems = current.bookingId === bookingId ? current.items : restoredExtraItems
      return { bookingId, items: typeof next === 'function' ? next(currentItems) : next }
    })
  }
  const extraSectionOpen = (extraSectionState.bookingId === bookingId && extraSectionState.open) || restoredExtraItems.length > 0
  const setExtraSectionOpen = (open: boolean) => setExtraSectionState({ bookingId, open })
  const extraSubmissionLocked = submissionState?.bookingId === bookingId
    ? submissionState.locked
    : Boolean(storedIdempotencyKey && canAdjustConsumption && open && (
      stagedExtrasQuery.isPending || stagedExtrasQuery.isError || matchingStagedItems.length > 0
    ))
  const stagedLookupBlocked = Boolean(storedIdempotencyKey && canAdjustConsumption && open && (stagedExtrasQuery.isPending || stagedExtrasQuery.isError))

  const sourceDefaults = useMemo(() => consumptionQuery.data?.defaults.length
    ? consumptionQuery.data.defaults
    : consumptionQuery.data?.items || [], [consumptionQuery.data])
  const defaultItems = useMemo(() => sourceDefaults.map((item) => {
    const estimate = estimateQuery.data?.items.find((entry) =>
      (item.stockId && entry.stockId === item.stockId)
      || (entry.productId === item.productId && entry.unit === item.unit),
    )
    return {
      ...item,
      availableStock: estimate?.availableStock ?? item.availableStock,
      remainingStock: (estimate?.availableStock ?? item.availableStock) - item.requiredQuantity,
      available: estimate ? estimate.available : item.available,
      stockVerified: Boolean(estimate || item.stockVerified),
    }
  }), [estimateQuery.data, sourceDefaults])

  const requestedByStockUnit = new Map<string, { quantity: number; available: number; productName: string; unit: string }>()
  const addStockRequest = (stockId: string, unit: string, requested: number, fallbackAvailable: number, productName: string) => {
    const product = allProducts.find((item) => item.stockId === stockId)
    const convertedQuantity = product ? quantityInStockUnit(product, unit, requested) : undefined
    const key = product ? stockId : stockUnitKey(stockId, unit)
    const current = requestedByStockUnit.get(key)
    requestedByStockUnit.set(key, {
      quantity: (current?.quantity || 0) + (product ? convertedQuantity ?? Number.POSITIVE_INFINITY : requested),
      available: product ? product.availableStock : fallbackAvailable,
      productName,
      unit: product?.stockUnit || unit,
    })
  }
  for (const item of defaultItems) {
    if (!item.stockId) continue
    addStockRequest(item.stockId, item.unit || 'PIECE', Number(item.requiredQuantity || 0), Number(item.availableStock || 0), item.productName)
  }
  for (const item of extraItems) {
    addStockRequest(
      item.stockId,
      item.unit,
      Number(item.quantity || 0),
      Number(item.availableByUnit[item.unit] ?? item.availableStock),
      item.productName,
    )
  }
  const unavailable = [...requestedByStockUnit.values()].filter((item) => item.quantity > item.available)
  const invalidExtra = extraItems.some((item) => !Number.isFinite(Number(item.quantity)) || Number(item.quantity) <= 0)

  const totalsByUnit = useMemo(() => {
    const totals = new Map<string, { defaults: number; extras: number }>()
    for (const item of defaultItems) {
      const unit = String(item.unit || 'PIECE').toUpperCase()
      const current = totals.get(unit) || { defaults: 0, extras: 0 }
      current.defaults += Number(item.requiredQuantity || 0)
      totals.set(unit, current)
    }
    for (const item of extraItems) {
      const unit = item.unit.toUpperCase()
      const current = totals.get(unit) || { defaults: 0, extras: 0 }
      current.extras += Number(item.quantity || 0)
      totals.set(unit, current)
    }
    return [...totals.entries()].map(([unit, values]) => ({ unit, ...values, total: values.defaults + values.extras }))
  }, [defaultItems, extraItems])

  const addExtraProduct = () => {
    const selected = allProducts.find((product) => product.stockId === selectedProductId)
    const amount = Number(quantity)
    if (!selected || !selectedUnit || !Number.isFinite(amount) || amount <= 0) {
      toast.error('Choose a product, unit, and quantity greater than zero.')
      return
    }
    if (amount > selectedStock) {
      toast.error(`Only ${displayQuantity(selectedStock)} ${unitLabels[selectedUnit]} is available.`)
      return
    }
    setExtraItems((current) => [...current, {
      rowKey: `${selected.stockId}:${Date.now()}:${current.length}`,
      inventoryProductId: selected.productId,
      stockId: selected.stockId,
      variantId: selected.variantId,
      productName: [selected.productName, selected.variantName].filter(Boolean).join(' — '),
      availableStock: selected.availableStock,
      stockUnit: selected.stockUnit.toUpperCase() as InventoryConsumptionUnit,
      availableByUnit: selected.availableByUnit,
      quantity: amount,
      unit: selectedUnit,
      reason: reason.trim(),
    }])
    setProductPickerOpen(false)
    setSelectedProductId('')
    setProductSearch('')
    setQuantity('1')
    setSelectedUnit('')
    setReason('')
  }

  const idempotencyKey = () => {
    if (idempotencyKeyRef.current?.bookingId === bookingId) return idempotencyKeyRef.current.key
    const storageKey = keyForStock(bookingId)
    const existing = sessionStorage.getItem(storageKey)
    const key = existing || crypto.randomUUID()
    sessionStorage.setItem(storageKey, key)
    idempotencyKeyRef.current = { bookingId, key }
    return key
  }

  const complete = async () => {
    if (submissionLock.current || isSubmitting || permissionsLoading
      || (inventoryEnabled && (consumptionQuery.isLoading || estimateQuery.isLoading))
      || (canAdjustConsumption && (unavailable.length > 0 || invalidExtra))) return
    submissionLock.current = true
    setIsSubmitting(true)
    try {
      if (extraItems.length && canAdjustConsumption) {
        setSubmissionState({ bookingId, locked: true })
        const key = idempotencyKey()
        await bookingInventoryService.saveExtraConsumption({
          bookingId,
          salonId,
          branchId,
          extraConsumptions: extraItems.map((item) => ({
            inventoryProductId: item.inventoryProductId,
            stockId: item.stockId,
            variantId: item.variantId,
            quantity: Number(item.quantity),
            unit: item.unit,
            reason: item.reason || undefined,
          })),
        }, key)
      }
      const booking = await bookingService.completeBooking(bookingId)
      sessionStorage.removeItem(keyForStock(bookingId))
      setSubmissionState({ bookingId, locked: false })
      idempotencyKeyRef.current = null
      onCompleted(booking)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['booking-inventory-consumption', bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['booking-inventory-estimate', bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['booking-extra-inventory-products', bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['booking-staged-extra-consumption', bookingId] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-low-stock'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['inventory-consumption-analytics'] }),
      ])
      onOpenChange(false)
      toast.success('Service completed and inventory refreshed.')
    } catch (error) {
      const response = (error as CompletionError)?.response
      const status = response?.status
      if (extraItems.length && status && status >= 400 && status < 500 && status !== 409) {
        sessionStorage.removeItem(keyForStock(bookingId))
        setSubmissionState({ bookingId, locked: false })
        idempotencyKeyRef.current = null
      }
      console.error('Booking completion failed', error)
      if (response?.data?.message) toast.error(response.data.message)
      else if (status === 403) toast.error('You do not have permission to complete this booking.')
      else if (status === 409 || response?.data?.code === 'INSUFFICIENT_INVENTORY') toast.error('Inventory changed and is no longer sufficient. Retry with the staged extra consumption or refresh stock before continuing.')
      else toast.error('Unable to complete the service. Please retry.')
    } finally {
      submissionLock.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !isSubmitting && onOpenChange(next)}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Complete service</DialogTitle>
          <DialogDescription>Default consumption is applied automatically by the backend. Only additional usage is entered here; stock is deducted when the service is completed.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <section className="rounded-lg border p-4">
            <h3 className="mb-2 text-sm font-semibold">Selected services</h3>
            <ul className="space-y-1 text-sm text-muted-foreground">{services.map((service, index) => <li key={`${service.name}-${index}`}>{service.name} · Qty {service.quantity || 1}</li>)}</ul>
          </section>

          {(consumptionQuery.isLoading || estimateQuery.isLoading) && <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading default consumption…</div>}
          {(consumptionQuery.isError || estimateQuery.isError || (estimateQuery.data?.configured && estimateQuery.data.message)) && (
            <div role="alert" className="rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
              Inventory details could not be fully loaded. The backend will validate default stock when the service is completed.
              <Button className="ml-2" size="sm" variant="outline" onClick={() => {
                void consumptionQuery.refetch()
                void estimateQuery.refetch()
              }}>Retry</Button>
            </div>
          )}

          {inventoryEnabled && (
            <section className="space-y-3 rounded-lg border p-4">
              <div>
                <h3 className="text-sm font-semibold">Default Consumption</h3>
                <p className="text-xs text-muted-foreground">Configured quantities are applied automatically on completion.</p>
              </div>
              {consumptionQuery.isSuccess && !defaultItems.length
                ? <p className="text-sm text-muted-foreground">No automatic product consumption is configured for these services.</p>
                : <div className="space-y-2">
                  {defaultItems.map((item, index) => <div key={`${item.stockId || item.productName}-${item.serviceId || index}`} className="flex flex-col gap-2 rounded-md bg-muted/30 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div><p className="font-medium">{item.productName}</p><p className="text-xs text-muted-foreground">{item.serviceName}</p></div>
                    <div className="text-sm sm:text-right">
                      <p>Default usage: <strong>{displayQuantity(item.requiredQuantity)} {unitLabels[item.unit || 'PIECE']}</strong></p>
                      <p className="text-xs text-muted-foreground">{item.stockVerified ? `Available: ${displayQuantity(item.availableStock)} ${unitLabels[item.unit || 'PIECE']}` : 'Stock checked by backend'}</p>
                      <p className="text-xs font-medium text-emerald-700">Automatically applied</p>
                    </div>
                  </div>)}
                </div>}
            </section>
          )}

          {inventoryEnabled && canAdjustConsumption && (!extraSectionOpen && !extraItems.length
            ? <Button type="button" variant="outline" className="w-full justify-start" onClick={() => { setExtraSectionOpen(true); setProductPickerOpen(true) }} disabled={extraSubmissionLocked || !canSelectProducts}>
              <Plus className="mr-2 h-4 w-4" />Add Extra Product Consumption
            </Button>
            : <section className="space-y-3 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h3 className="text-sm font-semibold">Extra Product Consumption</h3><p className="text-xs text-muted-foreground">Optional. Add only the quantity used beyond the automatic defaults.</p></div>
                <Button type="button" size="sm" variant="outline" onClick={() => { setExtraSectionOpen(true); setProductPickerOpen(true) }} disabled={extraSubmissionLocked || !canSelectProducts}>
                  <Plus className="mr-1 h-4 w-4" />Add extra product
                </Button>
              </div>
              {extraSubmissionLocked && <p role="status" className="text-xs text-amber-800">Extra consumption has been submitted for this booking. Keep the entries unchanged and retry completion to avoid duplicate stock deductions.</p>}
              {storedIdempotencyKey && stagedExtrasQuery.isError && <p role="alert" className="text-sm text-destructive">Unable to verify previously submitted extras. Retry the staged consumption lookup before completing.</p>}
              {!!extraItems.length && <div className="space-y-2">
                {extraItems.map((item) => <div key={item.rowKey} className="grid gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto_auto] sm:items-start">
                  <div><p className="font-medium">{item.productName}</p><p className="text-xs text-muted-foreground">Available: {displayQuantity(Number(item.availableByUnit[item.unit] ?? item.availableStock))} {unitLabels[item.availableByUnit[item.unit] === undefined ? item.stockUnit : item.unit]}</p>
                    <Input className="mt-2" aria-label={`Reason for extra ${item.productName}`} placeholder="Reason (optional)" maxLength={500} value={item.reason} disabled={extraSubmissionLocked} onChange={(event) => setExtraItems((current) => current.map((entry) => entry.rowKey === item.rowKey ? { ...entry, reason: event.target.value } : entry))} />
                  </div>
                  <label className="space-y-1 text-xs">Extra quantity
                    <Input className="w-full sm:w-28" type="number" min="0.001" step="0.001" value={item.quantity} disabled={extraSubmissionLocked} onChange={(event) => setExtraItems((current) => current.map((entry) => entry.rowKey === item.rowKey ? { ...entry, quantity: Number(event.target.value) } : entry))} />
                    <span className="block text-muted-foreground">{unitLabels[item.unit]}</span>
                  </label>
                  <Button type="button" variant="ghost" size="icon" aria-label={`Remove extra ${item.productName}`} disabled={extraSubmissionLocked} onClick={() => setExtraItems((current) => current.filter((entry) => entry.rowKey !== item.rowKey))}><Trash2 className="h-4 w-4" /></Button>
                </div>)}
              </div>}
              {unavailable.length > 0 && <p role="alert" className="flex items-start gap-2 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Insufficient stock: {unavailable.map((item) => `${item.productName} needs ${displayQuantity(item.quantity)} ${unitLabels[item.unit as InventoryConsumptionUnit] || item.unit}; ${displayQuantity(item.available)} available`).join('; ')}.</p>}
            </section>)}

          {!!totalsByUnit.length && <section className="space-y-2 rounded-lg border p-4">
            <h3 className="text-sm font-semibold">Consumption summary</h3>
            {totalsByUnit.map((item) => <div key={item.unit} className="grid grid-cols-3 gap-2 text-sm">
              <span>{unitLabels[item.unit as InventoryConsumptionUnit] || item.unit}</span>
              <span>Default: {displayQuantity(item.defaults)}</span>
              <span>Extra: {displayQuantity(item.extras)} · Total: <strong>{displayQuantity(item.total)}</strong></span>
            </div>)}
          </section>}
          {inventoryEnabled && !canAdjustConsumption && <p className="rounded-md border p-3 text-sm text-muted-foreground">Inventory is view-only for your role. Configured defaults will still be applied automatically by the backend.</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>Cancel</Button>
          <Button type="button" onClick={() => void complete()} disabled={permissionsLoading || isSubmitting || (inventoryEnabled && (consumptionQuery.isLoading || estimateQuery.isLoading)) || (canAdjustConsumption && (unavailable.length > 0 || invalidExtra || stagedLookupBlocked))}>
            {isSubmitting ? 'Completing…' : 'Confirm & Complete'}
          </Button>
        </DialogFooter>
      </DialogContent>

      <Dialog open={productPickerOpen} onOpenChange={setProductPickerOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add extra product</DialogTitle>
            <DialogDescription>Select a stock product and enter only the additional quantity consumed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <label className="block space-y-2 text-sm"><span>Inventory category</span>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3" value={categoryId} onChange={(event) => { setCategoryId(event.target.value); setSelectedProductId(''); setSelectedUnit('') }}>
                <option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
              </select>
            </label>
            {productsQuery.isLoading && <p role="status" className="text-sm text-muted-foreground">Loading available inventory products…</p>}
            {productsQuery.isError && <p role="alert" className="text-sm text-destructive">Could not load authorized inventory products. Close and retry the product selector.</p>}
            <Input aria-label="Search inventory products" placeholder="Search products" value={productSearch} onChange={(event) => setProductSearch(event.target.value)} />
            {productsQuery.isSuccess && !products.length && <p className="text-sm text-muted-foreground">No in-scope stock products match this search.</p>}
            {!!products.length && <label className="block space-y-2 text-sm"><span>Product</span>
              <select className="h-10 w-full rounded-md border border-input bg-background px-3" value={selectedProductId} onChange={(event) => {
                const product = allProducts.find((item) => item.stockId === event.target.value)
                setSelectedProductId(event.target.value)
                setSelectedUnit((product?.units[0] || '') as InventoryConsumptionUnit | '')
              }}>
                <option value="">Select product</option>
                {products.map((product) => <option key={product.stockId} value={product.stockId}>{[product.productName, product.variantName].filter(Boolean).join(' — ')} · {displayQuantity(product.availableStock)} {unitLabels[product.stockUnit as InventoryConsumptionUnit] || product.stockUnit}</option>)}
              </select>
            </label>}
            {selectedProduct && (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-md bg-muted/50 p-3 text-sm"><span className="text-muted-foreground">Available stock</span><p className="mt-1 font-semibold">{displayQuantity(selectedStock)} {unitLabels[selectedUnit as InventoryConsumptionUnit] || selectedUnit}</p></div>
                <label className="space-y-2 text-sm"><span>Extra quantity</span><Input type="number" min="0.001" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label>
                <label className="space-y-2 text-sm sm:col-span-2"><span>Unit</span><select className="h-10 w-full rounded-md border border-input bg-background px-3" value={selectedUnit} onChange={(event) => setSelectedUnit(event.target.value as InventoryConsumptionUnit)}>{selectedProduct.units.map((unit) => <option key={unit} value={unit}>{unitLabels[unit] || unit}</option>)}</select></label>
                <label className="space-y-2 text-sm sm:col-span-2"><span>Reason (optional)</span><Input maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder="e.g. Additional product required" /></label>
                {Number(quantity) > selectedStock && <p role="alert" className="text-sm text-destructive sm:col-span-2">Insufficient stock for this extra quantity.</p>}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setProductPickerOpen(false)}>Cancel</Button>
            <Button type="button" onClick={addExtraProduct} disabled={!selectedProduct || !selectedUnit || !Number.isFinite(Number(quantity)) || Number(quantity) <= 0 || Number(quantity) > selectedStock}>
              Add extra product
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
