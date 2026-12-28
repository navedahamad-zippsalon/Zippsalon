import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, Edit, Eye, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { inventoryService } from '@/services/inventory.service'
import type { Product } from '@/types/inventory'
import { labelForUnit } from '@/lib/inventory-units'

interface ProductCardProps {
  product: Product
  onEdit: (product: Product) => void
  onView: (product: Product) => void
  onDelete: () => void
  canEdit?: boolean
  canDelete?: boolean
  canManageStatus?: boolean
}

export function ProductCard({ product, onEdit, onView, onDelete, canEdit = true, canDelete = true, canManageStatus = true }: ProductCardProps) {
  const queryClient = useQueryClient()
  const [showStatusMenu, setShowStatusMenu] = useState(false)
  const currentStatus = product.listingStatus || product.status || 'DRAFT'

  const statusMutation = useMutation({
    mutationFn: async (status: string) =>
      inventoryService.updateProductStatus(product.id, status as 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendor-products'] })
      queryClient.invalidateQueries({ queryKey: ['admin-products'] })
      toast.success('Product status updated.')
      setShowStatusMenu(false)
    },
    onError: (error: unknown) => {
      const message = (error as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Unable to update status.'
      toast.error(message)
    },
  })

  const isLoading = statusMutation.isPending
  const primaryImage = product.images?.find((img) => img.isPrimary)?.url || product.images?.[0]?.url
  const statusColors: Record<string, string> = {
    PENDING: 'bg-yellow-100 text-yellow-800',
    ACTIVE: 'bg-green-100 text-green-800',
    INACTIVE: 'bg-gray-100 text-gray-800',
    ARCHIVED: 'bg-red-100 text-red-800',
    DRAFT: 'bg-slate-100 text-slate-800',
  }

  return (
    <div className="border rounded-lg overflow-hidden bg-white hover:shadow-lg transition-shadow">
      {/* Image Section */}
      <div className="relative bg-muted h-40 flex items-center justify-center overflow-hidden">
        {primaryImage ? (
          <img
            src={primaryImage}
            alt={product.name}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="text-muted-foreground text-sm">No image</div>
        )}
        <div className="absolute top-2 right-2 flex gap-1">
          <Badge className={statusColors[currentStatus] || 'bg-slate-100 text-slate-800'}>
            {currentStatus}
          </Badge>
        </div>
      </div>

      {/* Content Section */}
      <div className="p-4 space-y-3">
        {/* Product Name */}
        <div>
          <h3 className="font-semibold text-sm truncate">{product.name}</h3>
          <p className="text-xs text-muted-foreground truncate">{product.category?.name || 'No category'}</p>
        </div>

        {/* Product Details */}
        <div className="space-y-1 text-xs">
          {product.variants?.map((variant) => {
            const available = Math.max(Number(variant.stock || 0) - Number(variant.reservedQuantity || 0), 0)
            const unit = labelForUnit(variant.stockUnit || variant.weightUnit || variant.volumeUnit)
            return <div key={variant.id || variant.sku} className="space-y-1 border-t pt-2 first:border-0 first:pt-0">
              <p className="truncate font-medium">{variant.name || variant.sku || 'Default variant'}</p>
              <p className="text-muted-foreground">SKU: {variant.sku || '—'} · ₹{Number(variant.sellingPrice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</p>
              <div className="flex justify-between"><span className="text-muted-foreground">Available stock:</span><span className={available <= Number(variant.reorderLevel || 0) ? 'font-medium text-amber-700' : 'font-medium text-green-700'}>{available.toLocaleString()} {unit}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Default use:</span><span className="font-medium">{variant.automaticConsumptionEnabled && variant.defaultConsumptionQuantity != null ? `${Number(variant.defaultConsumptionQuantity).toLocaleString()} ${labelForUnit(variant.defaultConsumptionUnit)}/customer` : 'Not set'}</span></div>
              <div className="flex justify-between"><span className="text-muted-foreground">Minimum stock:</span><span className="font-medium">{Number(variant.reorderLevel || 0).toLocaleString()} {unit}</span></div>
            </div>
          })}
        </div>

        {/* Images Count */}
        {product.images && product.images.length > 0 && (
          <div className="text-xs text-muted-foreground pt-2 border-t">
            📷 {product.images.length} image{product.images.length !== 1 ? 's' : ''}
          </div>
        )}

        {/* Status Management Dropdown */}
        {canManageStatus && <div className="relative pt-2 border-t">
          <button
            onClick={() => setShowStatusMenu(!showStatusMenu)}
            disabled={isLoading || currentStatus === 'ARCHIVED'}
            className="w-full text-xs py-1.5 px-2 border rounded hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isLoading ? <Loader2 className="h-3 w-3 inline mr-1 animate-spin" /> : '⚙️'} Change Status
          </button>
          {showStatusMenu && currentStatus !== 'ARCHIVED' && (
            <div className="absolute top-full left-0 right-0 mt-1 border rounded bg-white shadow-lg z-10">
              {['PENDING', 'ACTIVE', 'INACTIVE'].map((status) => (
                <button
                  key={status}
                  onClick={() => statusMutation.mutate(status)}
                  disabled={statusMutation.isPending || status === currentStatus}
                  className={`w-full text-xs py-2 px-3 text-left hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${
                    status === currentStatus ? 'bg-blue-50 font-semibold' : ''
                  }`}
                >
                  {statusMutation.isPending ? <Loader2 className="h-3 w-3 inline mr-2 animate-spin" /> : '●'} {status}
                </button>
              ))}
            </div>
          )}
        </div>}

        {/* Action Buttons */}
        <div className="flex gap-2 pt-2">
          <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => onView(product)}
            disabled={isLoading}
          >
            <Eye className="h-3 w-3 mr-1" /> View
          </Button>
          {canEdit && <Button
            size="sm"
            variant="outline"
            className="flex-1"
            onClick={() => onEdit(product)}
            disabled={isLoading}
          >
            <Edit className="h-3 w-3 mr-1" /> Edit
          </Button>}
          {canDelete && <Button
            size="sm"
            variant="outline"
            className="flex-1 text-red-600 hover:text-red-700"
            onClick={onDelete}
            disabled={isLoading}
          >
            <Archive className="h-3 w-3 mr-1" />
            Archive
          </Button>}
        </div>
      </div>
    </div>
  )
}
