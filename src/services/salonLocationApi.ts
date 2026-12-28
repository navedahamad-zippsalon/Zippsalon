import apiClient from '@/lib/api-client'

export interface SalonLocationDetails {
  timings?: unknown
  settings?: unknown
  address?: unknown
  parent?: unknown
  salon?: unknown
}

export const salonLocationApi = {
  get: async (locationId: string, signal?: AbortSignal): Promise<SalonLocationDetails> => {
    const response = await apiClient.get<{ data: SalonLocationDetails }>(`/salons/${locationId}`, { signal })
    return response.data.data
  },
}
