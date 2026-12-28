import { Loader2, Edit, Image as ImageIcon, CheckCircle2, Clock, AlertCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ProductStatusManager } from './ProductStatusManager'
import type { Product } from '@/types/inventory'

interface EnhancedProductDetailsProps {
  product?: Product
  loading: boolean
  error: unknown
  onEdit: () => void
  onBack: () => void
  onStatusChange?: (status: string) => void
  onDelete?: () => void
  readOnly?: boolean
  canEdit?: boolean
  canChangeStatus?: boolean
  canDelete?: boolean
}

function money(value: unknown) {
  return `₹${Number(value || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const STATUS_ICON_MAP: Record<string, React.ReactNode> = {
  PENDING: <Clock className="h-4 w-4 text-yellow-600" />,
  ACTIVE: <CheckCircle2 className="h-4 w-4 text-green-600" />,
  INACTIVE: <AlertCircle className="h-4 w-4 text-orange-600" />,
  ARCHIVED: <AlertCircle className="h-4 w-4 text-gray-600" />,
}

export function EnhancedProductDetails({
  product,
  loading,
  error,
  onEdit,
  onBack,
  onStatusChange,
  onDelete,
  readOnly = false,
  canEdit = true,
  canChangeStatus = true,
  canDelete = true,
}: EnhancedProductDetailsProps) {
  if (loading) {
    return (
      <div className="p-8 flex items-center justify-center h-96">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    )
  }

  if (error || !product) {
    return (
      <div className="p-8">
        <p className="text-sm text-red-600">
          {(error as { response?: { data?: { message?: string } } })?.response?.data?.message ||
            'Unable to load product details.'}
        </p>
      </div>
    )
  }

  const status = (product.listingStatus || product.status || 'DRAFT') as string
  const isVendor = !!product.vendor || !!product.vendorProductId

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        {isVendor && !readOnly && canEdit && (
          <Button onClick={onEdit}>
            <Edit className="h-4 w-4 mr-2" />
            Edit Product
          </Button>
        )}
      </div>

      {/* Product Info */}
      <div className="border rounded-xl p-6 space-y-4">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <h1 className="text-3xl font-bold">{product.name}</h1>
            <Badge variant="outline" className="text-sm">
              {STATUS_ICON_MAP[status]}
              <span className="ml-2">{status}</span>
            </Badge>
          </div>
          <p className="text-muted-foreground text-lg">{product.description || 'No description provided.'}</p>
        </div>

        {product.shortDescription && (
          <p className="text-sm text-gray-600 italic">"{product.shortDescription}"</p>
        )}
      </div>

      {/* Product Images */}
      {product.images && product.images.length > 0 && (
        <div className="border rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-5 w-5" />
            <h2 className="font-semibold">Product Images</h2>
            <Badge variant="secondary">{product.images.length} image(s)</Badge>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {product.images.map((img: any) => (
              <div key={img.id} className="relative group">
                <div className="aspect-square rounded-lg overflow-hidden bg-gray-100 border border-gray-200">
                  <img
                    src={img.url}
                    alt={img.altText || 'Product image'}
                    className="h-full w-full object-cover hover:scale-105 transition-transform"
                  />
                </div>
                {img.isPrimary && (
                  <Badge className="absolute top-2 right-2 bg-blue-600">Primary</Badge>
                )}
                {img.altText && (
                  <p className="text-xs text-gray-600 mt-1 truncate">{img.altText}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Key Details */}
      <div className="grid gap-4 md:grid-cols-4">
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">Category</p>
          <p className="font-semibold mt-2">{product.category?.name || '-'}</p>
        </div>
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">Brand</p>
          <p className="font-semibold mt-2">{product.brand?.name || '-'}</p>
        </div>
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">GST Rate</p>
          <p className="font-semibold mt-2">{product.gstRate}%</p>
        </div>
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">HSN Code</p>
          <p className="font-semibold mt-2">{product.hsnCode || '-'}</p>
        </div>
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">Salon</p>
          <p className="font-semibold mt-2">{product.salon?.name || '-'}</p>
        </div>
        {product.branch && (
          <div className="border rounded-xl p-4">
            <p className="text-xs text-muted-foreground uppercase">Branch</p>
            <p className="font-semibold mt-2">{product.branch.name}</p>
          </div>
        )}
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">Type</p>
          <p className="font-semibold mt-2">{product.productType || '-'}</p>
        </div>
        <div className="border rounded-xl p-4">
          <p className="text-xs text-muted-foreground uppercase">Total Stock</p>
          <p className="font-semibold mt-2">
            {product.variants.reduce((sum, v) => sum + (v.stock || 0), 0)}
          </p>
        </div>
      </div>

      {/* Variants */}
      <div className="border rounded-xl p-6 space-y-4">
        <h2 className="text-lg font-semibold">Variants ({product.variants.length})</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 border-b">
              <tr>
                <th className="text-left p-3 font-semibold">Variant</th>
                <th className="text-left p-3 font-semibold">SKU</th>
                <th className="text-right p-3 font-semibold">Price</th>
                <th className="text-right p-3 font-semibold">MRP</th>
                <th className="text-right p-3 font-semibold">Cost</th>
                <th className="text-right p-3 font-semibold">Available stock</th>
                <th className="text-right p-3 font-semibold">Default consumption</th>
                <th className="text-right p-3 font-semibold">Minimum stock</th>
                <th className="text-right p-3 font-semibold">Automatic use</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {product.variants.map((variant) => (
                <tr key={variant.id || variant.sku}>
                  <td className="p-3">{variant.name || 'Default'}</td>
                  <td className="p-3 font-mono text-xs">{variant.sku}</td>
                  <td className="text-right p-3 font-semibold">{money(variant.sellingPrice)}</td>
                  <td className="text-right p-3">{money(variant.mrp)}</td>
                  <td className="text-right p-3">{money(variant.costPrice)}</td>
                  <td className="text-right p-3">
                    <Badge variant={Number(variant.stock || 0) <= Number(variant.reorderLevel || 0) ? 'destructive' : 'default'}>
                      {Math.max(Number(variant.stock || 0) - Number(variant.reservedQuantity || 0), 0).toLocaleString()} {variant.stockUnit === 'CUSTOM' ? variant.customUnitName : variant.stockUnit ? variant.stockUnit.toLowerCase() : ''}
                    </Badge>
                  </td>
                  <td className="text-right p-3">
                    {variant.automaticConsumptionEnabled && variant.defaultConsumptionQuantity != null && variant.defaultConsumptionUnit
                      ? `${Number(variant.defaultConsumptionQuantity).toLocaleString()} ${variant.defaultConsumptionUnit === 'CUSTOM' ? variant.customUnitName || 'custom' : variant.defaultConsumptionUnit.toLowerCase()}/customer`
                      : 'Not set'}
                  </td>
                  <td className="text-right p-3">{Number(variant.reorderLevel || 0).toLocaleString()} {variant.stockUnit === 'CUSTOM' ? variant.customUnitName : variant.stockUnit ? variant.stockUnit.toLowerCase() : ''}</td>
                  <td className="text-right p-3">{variant.automaticConsumptionEnabled ? 'Enabled' : 'Disabled'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Status Management for Vendors */}
      {isVendor && !readOnly && (canChangeStatus || canDelete) && (
        <div className="border rounded-xl p-6">
          <h2 className="text-lg font-semibold mb-4">Product Status</h2>
          <ProductStatusManager
            productId={product.id}
            currentStatus={status as 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'}
            isListed={status === 'ACTIVE'}
            onStatusChange={onStatusChange}
            onDelete={onDelete}
            canChangeStatus={canChangeStatus}
            canDelete={canDelete}
          />
        </div>
      )}
    </div>
  )
}
