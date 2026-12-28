import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, PackageX } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { InventoryPagination } from '@/components/inventory/InventoryPagination'
import { inventoryService } from '@/services/inventory.service'
import type { InventoryStock } from '@/types/inventory'
import { labelForUnit } from '@/lib/inventory-units'

interface InventoryLowStockAlertsProps {
  salonId?: string
  branchId?: string
  scopeReady: boolean
  scopeError?: boolean
  onRetryScope?: () => void
  criticalCount: number
  canManageStock: boolean
  onUpdateStock: (stock: InventoryStock) => void
}

const availableQuantity = (stock: InventoryStock) =>
  Math.max(Number(stock.quantity || 0) - Number(stock.reservedQuantity || stock.reserved || 0), 0)

const productName = (stock: InventoryStock) =>
  stock.variant?.product?.name || stock.product?.name || stock.variant?.name || 'Inventory product'

export default function InventoryLowStockAlerts({
  salonId,
  branchId,
  scopeReady,
  scopeError = false,
  onRetryScope,
  criticalCount,
  canManageStock,
  onUpdateStock,
}: InventoryLowStockAlertsProps) {
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)
  const query = useQuery({
    queryKey: ['inventory-low-stock', salonId, branchId, page, limit],
    queryFn: () => inventoryService.getScopedLowStock({ salonId, branchId, page, limit }),
    enabled: scopeReady,
    retry: 1,
  })
  const items = query.data?.data || []
  return (
    <section className="space-y-4 rounded-xl border p-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4 text-amber-600" />Low stock alerts</h2>
          <p className="mt-1 text-sm text-muted-foreground">Products at or below their configured minimum stock level.</p>
        </div>
        <div className="flex gap-2">
          <Badge variant="outline" className="border-amber-300 text-amber-800">{query.data?.meta.total || 0} low stock</Badge>
          <Badge variant="outline" className="border-red-300 text-red-700">{criticalCount} out of stock</Badge>
        </div>
      </header>

      {scopeError ? <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">Unable to load salon access. <Button size="sm" variant="outline" onClick={onRetryScope}>Retry</Button></div>
        : !scopeReady || query.isLoading ? <div role="status" className="h-24 animate-pulse rounded-lg bg-muted" />
        : query.isError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 p-3 text-sm text-destructive">
          <span>Unable to load low-stock products.</span>
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
        </div>
          : !items.length ? <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed p-8 text-sm text-muted-foreground"><PackageX className="h-4 w-4" />All products are above their minimum stock levels.</div>
            : <ul className="divide-y">
              {items.map((item) => {
                const available = availableQuantity(item)
                const minimum = Number(item.reorderLevel || 0)
                const critical = available <= 0
                const unit = labelForUnit(item.variant?.stockUnit || item.variant?.purchaseUnit)
                return <li key={item.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{productName(item)}</p>
                      <Badge variant="outline" className={critical ? 'border-red-300 bg-red-50 text-red-700' : 'border-amber-300 bg-amber-50 text-amber-800'}>
                        {available <= 0 ? 'Out of stock' : critical ? 'Critical' : 'Low stock'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                      Available: <strong className="text-foreground">{available.toLocaleString()} {unit}</strong>
                      {' · '}Minimum required: {minimum.toLocaleString()} {unit}
                      {(item.branch?.name || item.salon?.name) && ` · ${item.branch?.name || item.salon?.name}`}
                    </p>
                  </div>
                  <Button size="sm" variant="outline" disabled={!canManageStock} onClick={() => onUpdateStock(item)}>
                    Update stock
                  </Button>
                </li>
              })}
            </ul>}

      {query.data?.meta.total ? <InventoryPagination
        page={page}
        pages={query.data.meta.pages}
        total={query.data.meta.total}
        limit={query.data.meta.limit}
        isFetching={query.isFetching}
        setPage={setPage}
        setLimit={(value) => { setLimit(value); setPage(1) }}
      /> : null}
    </section>
  )
}
