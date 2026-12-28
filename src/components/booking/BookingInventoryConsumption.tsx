import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, PackageCheck } from 'lucide-react'
import { usePermissionContext } from '@/components/PermissionGuard'
import { Button } from '@/components/ui/button'
import { bookingInventoryService } from '@/services/booking-inventory.service'

interface ServiceSelection {
  serviceId: string
  quantity: number
  name?: string
}

export default function BookingInventoryConsumption({
  bookingId,
  services = [],
}: {
  bookingId?: string
  salonId?: string
  branchId?: string
  services?: ServiceSelection[]
}) {
  const { hasModuleAccess, isLoading: permissionsLoading } = usePermissionContext()
  const inventoryEnabled = hasModuleAccess('inventory')
  const query = useQuery({
    queryKey: ['booking-inventory-estimate', bookingId],
    queryFn: ({ signal }) => bookingInventoryService.getEstimate(bookingId || '', signal),
    enabled: inventoryEnabled && Boolean(bookingId),
    retry: 1,
  })
  const consumptionQuery = useQuery({
    queryKey: ['booking-inventory-consumption', bookingId],
    queryFn: ({ signal }) => bookingInventoryService.getConsumption(bookingId || '', signal),
    enabled: inventoryEnabled && Boolean(bookingId),
    retry: 1,
  })
  const finalized = Boolean(consumptionQuery.data?.finalized)
  const recordedItems = consumptionQuery.data?.items || []
  const sourceItems = bookingId && consumptionQuery.data
    ? (recordedItems.length ? recordedItems : consumptionQuery.data.defaults)
    : []
  const items = sourceItems.map((item) => {
    const stockEstimate = !finalized
      ? query.data?.items.find((estimate) => estimate.productId === item.productId && estimate.unit === item.unit)
      : undefined
    const quantity = item.actualQuantity ?? item.requiredQuantity
    const availableStock = stockEstimate?.availableStock ?? 0
    return {
      ...item,
      availableStock,
      remainingStock: availableStock - quantity,
      stockVerified: Boolean(stockEstimate),
      available: stockEstimate ? stockEstimate.available : true,
    }
  })
  if (permissionsLoading || !inventoryEnabled) return null

  return (
    <section className="space-y-3 rounded-xl border bg-muted/20 p-4">
      <div className="flex items-center gap-2">
        <PackageCheck className="h-4 w-4 text-primary" />
        <h3 className="font-semibold">{finalized ? 'Inventory consumed' : 'Inventory estimate'}</h3>
      </div>
      {(query.isLoading || consumptionQuery.isLoading) && <p role="status" className="text-sm text-muted-foreground">Loading inventory information…</p>}
      {query.isError && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
          <span>
            Inventory information is currently unavailable. You can continue with booking.
          </span>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      )}
      {bookingId && consumptionQuery.isError && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Recorded inventory consumption could not be loaded.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void consumptionQuery.refetch()}>Retry</Button>
        </div>
      )}
      {!bookingId && services.some((service) => service.serviceId) && (
        <p className="text-sm text-muted-foreground">Automatic consumption is configured on inventory products. The backend checks stock and applies defaults when the booking is completed.</p>
      )}
      {query.data?.configured && query.data.message && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-900">
          <span>Inventory availability could not be calculated. You can continue; the backend validates stock during service completion.</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
        </div>
      )}
      {items.length > 0 && (
        <div className="overflow-x-auto rounded-lg border bg-background">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b bg-muted/40 text-muted-foreground">
              <tr>{['Service', 'Category', 'Product', 'Available stock', 'Default quantity', 'Actual used', 'Estimated remaining', 'Status'].map((column) => <th key={column} className="px-3 py-2">{column}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item, index) => (
                <tr key={`${item.productId || item.productName}-${index}`}>
                  <td className="px-3 py-2">{item.serviceName || 'Service'}</td>
                  <td className="px-3 py-2">{item.category || '—'}</td>
                  <td className="px-3 py-2 font-medium">{item.productName}</td>
                  <td className="px-3 py-2">{item.stockVerified ? `${item.availableStock} ${item.unit || ''}` : 'Checked at completion'}</td>
                  <td className="px-3 py-2">{item.requiredQuantity} {item.unit || ''}</td>
                  <td className="px-3 py-2">{item.actualQuantity === undefined ? '—' : `${item.actualQuantity} ${item.unit || ''}`}</td>
                  <td className="px-3 py-2">{finalized ? '—' : item.stockVerified ? `${item.remainingStock} ${item.unit || ''}` : 'Checked at completion'}</td>
                  <td className={`px-3 py-2 font-medium ${item.available ? 'text-emerald-700' : 'text-destructive'}`}>
                    {!item.available && <AlertTriangle className="mr-1 inline h-3 w-3" />}
                    {finalized ? 'Consumed' : item.stockVerified ? (item.available ? 'Available' : 'Insufficient stock') : 'To verify'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
