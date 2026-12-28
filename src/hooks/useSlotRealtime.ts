import { useEffect, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryKey } from '@tanstack/react-query'
import { useAuthStore } from '@/store/useAuthStore'
import { socketService, type SlotSocketScope, type SlotSocketStatus } from '@/services/socketService'

export const useSlotRealtime = (
  scope: SlotSocketScope | null,
  queryKeys: QueryKey[],
  enabled = true,
) => {
  const queryClient = useQueryClient()
  const token = useAuthStore((state) => state.token)
  const queryKeyHash = JSON.stringify(queryKeys)
  const salonId = scope?.salonId
  const branchId = scope?.branchId
  const date = scope?.date
  const allowGuest = scope?.allowGuest
  const status = useSyncExternalStore(
    socketService.subscribeToStatus,
    socketService.getStatus,
    socketService.getStatus,
  ) as SlotSocketStatus
  const errorMessage = socketService.getErrorMessage()

  useEffect(() => {
    if (!enabled || !salonId || (!token && !allowGuest)) return
    return socketService.subscribeToSlotEvents({ salonId, branchId, date, allowGuest }, () => {
      const currentQueryKeys = JSON.parse(queryKeyHash) as QueryKey[]
      currentQueryKeys.forEach((queryKey) => {
        void queryClient.invalidateQueries({ queryKey })
      })
    })
  }, [allowGuest, branchId, date, enabled, queryClient, queryKeyHash, salonId, token])

  return { status, errorMessage }
}
