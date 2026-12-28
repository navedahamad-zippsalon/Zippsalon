import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Archive, CheckCircle2, Clock, AlertCircle, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { inventoryService } from '@/services/inventory.service'
import { cn } from '@/lib/utils'

type ProductStatus = 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'ARCHIVED'

interface ProductStatusManagerProps {
  productId: string
  currentStatus: ProductStatus
  isListed: boolean
  onStatusChange?: (status: ProductStatus) => void
  onDelete?: () => void
  canChangeStatus?: boolean
  canDelete?: boolean
}

const STATUS_INFO: Record<ProductStatus, { label: string; icon: React.ReactNode; color: string; description: string }> = {
  PENDING: {
    label: 'Pending',
    icon: <Clock className="h-4 w-4" />,
    color: 'bg-yellow-100 text-yellow-800 border-yellow-300',
    description: 'Product submitted, awaiting admin approval',
  },
  ACTIVE: {
    label: 'Active',
    icon: <CheckCircle2 className="h-4 w-4" />,
    color: 'bg-green-100 text-green-800 border-green-300',
    description: 'Product is active and visible',
  },
  INACTIVE: {
    label: 'Inactive',
    icon: <AlertCircle className="h-4 w-4" />,
    color: 'bg-orange-100 text-orange-800 border-orange-300',
    description: 'Product temporarily hidden',
  },
  ARCHIVED: {
    label: 'Archived',
    icon: <Archive className="h-4 w-4" />,
    color: 'bg-gray-100 text-gray-800 border-gray-300',
    description: 'Product deleted/archived',
  },
}

export function ProductStatusManager({
  productId,
  currentStatus,
  isListed,
  onStatusChange,
  onDelete,
  canChangeStatus = true,
  canDelete = true,
}: ProductStatusManagerProps) {
  const queryClient = useQueryClient()
  const [showDeleteDialog, setShowDeleteDialog] = useState(false)

  const statusMutation = useMutation({
    mutationFn: async (status: ProductStatus) => {
      return await inventoryService.updateProductStatus(productId, status)
    },
    onSuccess: (_, status) => {
      toast.success(`Product status updated to ${STATUS_INFO[status].label}`)
      onStatusChange?.(status)
      queryClient.invalidateQueries({ queryKey: ['vendor-product', productId] })
      queryClient.invalidateQueries({ queryKey: ['vendor-products'] })
      queryClient.invalidateQueries({ queryKey: ['admin-products'] })
    },
    onError: (error) => {
      toast.error(`Failed to update status: ${error instanceof Error ? error.message : 'Unknown error'}`)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      return await inventoryService.deleteVendorProduct(productId)
    },
    onSuccess: () => {
      toast.success('Product archived successfully')
      onDelete?.()
      setShowDeleteDialog(false)
      queryClient.invalidateQueries({ queryKey: ['vendor-products'] })
      queryClient.invalidateQueries({ queryKey: ['vendor-product', productId] })
    },
    onError: (error) => {
      toast.error(`Failed to delete product: ${error instanceof Error ? error.message : 'Unknown error'}`)
    },
  })

  const statusInfo = STATUS_INFO[currentStatus] || STATUS_INFO.PENDING
  const availableStatuses: ProductStatus[] = currentStatus === 'ARCHIVED' ? [] : ['PENDING', 'ACTIVE', 'INACTIVE']

  return (
    <div className="space-y-4">
      {/* Current Status Display */}
      <div className={cn('rounded-lg border-2 p-4', statusInfo.color)}>
        <div className="flex items-center gap-3">
          <div>{statusInfo.icon}</div>
          <div className="flex-1">
            <h3 className="font-semibold">{statusInfo.label}</h3>
            <p className="text-sm opacity-90">{statusInfo.description}</p>
          </div>
          {isListed && <Badge variant="default" className="bg-blue-600">Listed</Badge>}
        </div>
      </div>

      {/* Status Change Options */}
      {canChangeStatus && currentStatus !== 'ARCHIVED' && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-700">Change Status</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {availableStatuses.map((status) => {
              if (status === currentStatus) return null
              const info = STATUS_INFO[status]
              return (
                <Button
                  key={status}
                  variant="outline"
                  size="sm"
                  onClick={() => statusMutation.mutate(status)}
                  disabled={statusMutation.isPending}
                  className="flex flex-col items-center gap-1 h-auto py-3"
                >
                  {statusMutation.isPending && statusMutation.variables === status ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    info.icon
                  )}
                  <span className="text-xs">{info.label}</span>
                </Button>
              )
            })}
          </div>
        </div>
      )}

      {/* Delete Option */}
      {canDelete && currentStatus !== 'ARCHIVED' && (
        <div className="pt-4 border-t">
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setShowDeleteDialog(true)}
            disabled={deleteMutation.isPending}
            className="w-full sm:w-auto"
          >
            {deleteMutation.isPending ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="mr-2 h-4 w-4" />
                Delete Product
              </>
            )}
          </Button>
        </div>
      )}

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Product?</AlertDialogTitle>
            <AlertDialogDescription>
              This will archive the product. It will no longer be visible to customers, but your data will be preserved.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteMutation.mutate()}
              className="bg-red-600 hover:bg-red-700"
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Archived Message */}
      {currentStatus === 'ARCHIVED' && (
        <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 text-center">
          <Archive className="h-8 w-8 mx-auto mb-2 text-gray-400" />
          <p className="text-sm text-gray-600">This product has been archived and cannot be modified.</p>
        </div>
      )}
    </div>
  )
}
