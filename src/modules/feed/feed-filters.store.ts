import { create } from 'zustand'
import { normalizeFilters } from '@/lib/filter-utils'
import type { FeedListParams } from '@/types/feed'

export type FeedFilterKey = 'countryId' | 'cityId' | 'vendorId' | 'salonId' | 'branchId' | 'staffId' | 'status' | 'search' | 'fromDate' | 'toDate'
export type FeedFilters = Pick<FeedListParams, FeedFilterKey>
type FeedFilterLabels = Partial<Record<FeedFilterKey, string>>

const emptyFilters = (): FeedFilters => ({
  countryId: '', cityId: '', vendorId: '', salonId: '', branchId: '', staffId: '',
  status: '', search: '', fromDate: '', toDate: '',
})

const descendants: Partial<Record<FeedFilterKey, FeedFilterKey[]>> = {
  countryId: ['cityId', 'vendorId', 'salonId', 'branchId', 'staffId'],
  cityId: ['vendorId', 'salonId', 'branchId', 'staffId'],
  vendorId: ['salonId', 'branchId', 'staffId'],
  salonId: ['branchId', 'staffId'],
  branchId: ['staffId'],
}

const withoutFilter = (filters: FeedFilters, labels: FeedFilterLabels, key: FeedFilterKey) => {
  const nextFilters = { ...filters, [key]: '' }
  const nextLabels = { ...labels, [key]: '' }
  for (const child of descendants[key] || []) {
    nextFilters[child] = ''
    nextLabels[child] = ''
  }
  return { filters: nextFilters, labels: nextLabels }
}

interface FeedFiltersState {
  draftFilters: FeedFilters
  appliedFilters: FeedFilters
  draftLabels: FeedFilterLabels
  appliedLabels: FeedFilterLabels
  setDraftFilter: (key: FeedFilterKey, value: string, label?: string) => void
  applyFilters: () => void
  clearFilters: () => void
  removeAppliedFilter: (key: FeedFilterKey) => void
}

export const useFeedFiltersStore = create<FeedFiltersState>((set) => ({
  draftFilters: emptyFilters(),
  appliedFilters: emptyFilters(),
  draftLabels: {},
  appliedLabels: {},
  setDraftFilter: (key, value, label = '') => set((state) => {
    const nextFilters = { ...state.draftFilters, [key]: value }
    const nextLabels = { ...state.draftLabels, [key]: label }
    if (state.draftFilters[key] !== value) {
      for (const child of descendants[key] || []) {
        nextFilters[child] = ''
        nextLabels[child] = ''
      }
    }
    return { draftFilters: nextFilters, draftLabels: nextLabels }
  }),
  applyFilters: () => set((state) => ({
    appliedFilters: normalizeFilters(state.draftFilters) as FeedFilters,
    appliedLabels: { ...state.draftLabels },
  })),
  clearFilters: () => set({ draftFilters: emptyFilters(), appliedFilters: emptyFilters(), draftLabels: {}, appliedLabels: {} }),
  removeAppliedFilter: (key) => set((state) => {
    const next = withoutFilter(state.appliedFilters, state.appliedLabels, key)
    return { appliedFilters: next.filters, appliedLabels: next.labels, draftFilters: { ...next.filters }, draftLabels: { ...next.labels } }
  }),
}))