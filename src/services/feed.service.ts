import apiClient from '@/lib/api-client'
import { normalizeFilters } from '@/lib/filter-utils'
import type { CreatePostInput, CreateStoryInput, FeedFilterOption, FeedFilterOptionPage, FeedFiltersResponse, FeedListParams, FeedMedia, FeedPage, FeedPost, FeedStatusOption, FeedStory } from '@/types/feed'

const unwrap = (response: { data: any }) => response.data?.data ?? response.data
const compact = normalizeFilters
const media = (item: any): FeedMedia => {
  const base = String(apiClient.defaults.baseURL || '').replace(/\/api\/v1\/?$/, '')
  return { ...item, url: item.url?.startsWith('/') ? `${base}${item.url}` : item.url, type: String(item.type).toUpperCase() as FeedMedia['type'] }
}
const author = (item: any) => {
  const value = item.author || item.vendor
  return value ? { id: value.id, name: `${value.firstName || ''} ${value.lastName || ''}`.trim() || 'Vendor', avatarUrl: value.avatarUrl } : { id: '', name: 'Vendor' }
}
const entity = (item: any) => item ? {
  ...item,
  id: String(item.id ?? ''),
  name: String(item.name ?? item.label ?? [item.firstName, item.lastName].filter(Boolean).join(' ') ?? ''),
} : undefined
const post = (item: any): FeedPost => ({ ...item, author: author(item), vendor: entity(item.vendor), salon: entity(item.salon), branch: entity(item.branch), staff: entity(item.staff), city: entity(item.city), media: (item.media || []).map(media), likeCount: item.likeCount ?? item._count?.likes ?? 0, commentCount: item.commentCount ?? item._count?.comments ?? 0, shareCount: item.shareCount ?? item._count?.shares ?? 0, viewCount: item.viewCount ?? item._count?.views ?? 0, isLiked: item.isLiked ?? false })
const story = (item: any): FeedStory => ({ ...item, author: author(item), vendor: entity(item.vendor), salon: entity(item.salon), branch: entity(item.branch), staff: entity(item.staff), city: entity(item.city), media: (item.media || []).map(media), viewed: Boolean(item.viewed) })
const list = (value: any) => (Array.isArray(value) ? value : value?.items || []).map(post)
const storyList = (value: any) => {
  const items = Array.isArray(value) ? value : value?.items || value?.data || []
  return Array.isArray(items) ? items.map(story) : []
}
const collection = (value: any): any[] => {
  if (Array.isArray(value)) return value
  if (Array.isArray(value?.items)) return value.items
  if (Array.isArray(value?.results)) return value.results
  if (Array.isArray(value?.data)) return value.data
  return []
}
const option = (item: any): FeedFilterOption => ({
  ...item,
  id: String(item.id ?? item.value ?? ''),
  name: String(item.name ?? item.label ?? [item.firstName, item.lastName].filter(Boolean).join(' ') ?? ''),
})
const normalizeFeedFilterOptions = (value: any): FeedFiltersResponse => ({
  countries: collection(value?.countries).map(option),
  cities: collection(value?.cities).map(option),
  vendors: collection(value?.vendors).map(option),
  salons: collection(value?.salons).map(option),
  branches: collection(value?.branches).map(option),
  staff: collection(value?.staff).map(option),
  statuses: collection(value?.statuses).map((item: any): FeedStatusOption => ({ value: String(item.value ?? item.id ?? ''), label: String(item.label ?? item.name ?? item.value ?? '') })),
})
const pageResult = <T>(response: any, map: (item: any) => T, page: number, limit: number): FeedPage<T> => {
  const root = response?.data ?? response
  const payload = root?.data ?? root
  const items = collection(payload?.items ?? payload?.results ?? payload?.data ?? payload)
  const raw = payload?.pagination ?? root?.pagination ?? payload?.meta ?? root?.meta ?? {}
  const total = Number(raw.total ?? raw.count ?? items.length)
  const totalPages = Math.max(1, Number(raw.totalPages ?? raw.total_pages ?? raw.pages ?? (total ? Math.ceil(total / limit) : 1)))
  const currentPage = Number(raw.page ?? raw.currentPage ?? raw.current_page ?? page)
  return {
    items: items.map(map),
    pagination: {
      page: currentPage,
      limit: Number(raw.limit ?? limit),
      total,
      totalPages,
      hasNextPage: Boolean(raw.hasNextPage ?? raw.has_next_page ?? currentPage < totalPages),
      hasPreviousPage: Boolean(raw.hasPreviousPage ?? raw.has_previous_page ?? currentPage > 1),
    },
  }
}
const filterOptions = async (path: string, params: Record<string, unknown> = {}, page = 1, signal?: AbortSignal): Promise<FeedFilterOptionPage> => {
  const limit = 20
  const response = await apiClient.get<any>(path, { params: compact({ ...params, page, limit }), signal })
  const root = response?.data ?? response
  const payload = root?.data ?? root
  const items = collection(payload?.items ?? payload?.results ?? payload?.data ?? payload).map(option)
  const pagination = payload?.pagination ?? root?.pagination ?? payload?.meta ?? root?.meta ?? {}
  const totalPages = Number(pagination.totalPages ?? pagination.total_pages ?? pagination.pages ?? 1)
  const currentPage = Number(pagination.page ?? pagination.currentPage ?? page)
  const hasMore = Boolean(pagination.hasNextPage ?? pagination.has_next_page ?? pagination.hasNext ?? currentPage < totalPages)
  return { items, hasMore, nextPage: hasMore ? currentPage + 1 : undefined }
}

export const feedService = {
  getPosts: (params: FeedListParams = {}, signal?: AbortSignal) => apiClient.get<any>('/feed/posts', { params: compact(params), signal }).then(unwrap).then(list),
  getMyPosts: (params: FeedListParams = {}, signal?: AbortSignal) => feedService.getPosts(params, signal),
  getPost: (id: string) => apiClient.get<any>(`/feed/posts/${id}`).then(unwrap).then(post),
  createPost: (input: CreatePostInput) => apiClient.post<any>('/feed/posts', input).then(unwrap).then(post),
  updatePost: (id: string, input: Partial<CreatePostInput>) => apiClient.put<any>(`/feed/posts/${id}`, input).then(unwrap).then(post),
  deletePost: (id: string) => apiClient.delete(`/feed/posts/${id}`).then(unwrap),
  getStories: (params: FeedListParams = {}, signal?: AbortSignal) => apiClient.get<any>('/feed/stories', { params: compact(params), signal }).then(unwrap).then(storyList),
  getStory: (id: string) => apiClient.get<any>(`/feed/stories/${id}`).then(unwrap).then(story),
  createStory: (input: CreateStoryInput) => apiClient.post<any>('/feed/stories', input).then(unwrap).then(story),
  updateStory: (id: string, input: Partial<CreateStoryInput>) => apiClient.put<any>(`/feed/stories/${id}`, input).then(unwrap).then(story),
  deleteStory: (id: string) => apiClient.delete(`/feed/stories/${id}`).then(unwrap),
  viewStory: (id: string) => apiClient.post(`/feed/stories/${id}/view`).then(unwrap),
  likePost: (id: string) => apiClient.post(`/feed/posts/${id}/like`).then(unwrap),
  unlikePost: (id: string) => apiClient.delete(`/feed/posts/${id}/like`).then(unwrap),
  getComments: (id: string) => apiClient.get<any[]>(`/feed/posts/${id}/comments`).then(unwrap).then(items => items.map((item: any) => ({ ...item, author: author(item), message: item.message ?? item.body }))),
  addComment: (id: string, message: string) => apiClient.post(`/feed/posts/${id}/comments`, { message }).then(unwrap),
  updateComment: (_id: string, commentId: string, message: string) => apiClient.put(`/feed/comments/${commentId}`, { message }).then(unwrap),
  deleteComment: (_id: string, commentId: string) => apiClient.delete(`/feed/comments/${commentId}`).then(unwrap),
  sharePost: (id: string, platform: string) => apiClient.post(`/feed/posts/${id}/share`, { platform }).then(unwrap),
  recordView: (id: string) => apiClient.post(`/feed/posts/${id}/view`).then(unwrap),
  reportPost: (id: string, reason: string, description?: string) => apiClient.post(`/feed/posts/${id}/report`, { reason, description }).then(unwrap),
  getModeration: (params: FeedListParams = {}) => apiClient.get<any>('/admin/feed/posts', { params }).then(unwrap).then(list),
  getFeedFilters: async (search = '', signal?: AbortSignal) => {
    const response = await apiClient.get<any>('/admin/feed/filters', { params: compact({ search }), signal })
    return normalizeFeedFilterOptions(unwrap(response))
  },
  getFeedCountries: async (search = '', page = 1, signal?: AbortSignal): Promise<FeedFilterOptionPage> => {
    const limit = 20
    const response = await apiClient.get<any>('/admin/feed/filters', { params: compact({ search, page, limit }), signal })
    const root = response?.data ?? response
    const payload = root?.data ?? root
    const items = collection(payload?.countries).map(option)
    const pagination = payload?.pagination ?? root?.pagination ?? payload?.meta ?? root?.meta ?? {}
    const currentPage = Number(pagination.page ?? pagination.currentPage ?? page)
    const totalPages = Number(pagination.totalPages ?? pagination.total_pages ?? pagination.pages ?? 0)
    const explicitNext = pagination.hasNextPage ?? pagination.has_next_page ?? pagination.hasNext
    const hasMore = explicitNext === undefined ? (totalPages ? currentPage < totalPages : items.length >= limit) : Boolean(explicitNext)
    return { items, hasMore, nextPage: hasMore ? currentPage + 1 : undefined }
  },
  getFeedCities: (params: { countryId: string; search?: string }, page = 1, signal?: AbortSignal) => filterOptions('/admin/feed/filters/cities', params, page, signal),
  getFeedVendors: (params: { cityId?: string; search?: string }, page = 1, signal?: AbortSignal) => filterOptions('/admin/feed/filters/vendors', params, page, signal),
  getFeedSalons: (params: { cityId?: string; vendorId?: string; search?: string }, page = 1, signal?: AbortSignal) => filterOptions('/admin/feed/filters/salons', params, page, signal),
  getFeedBranches: (params: { salonId: string; search?: string }, page = 1, signal?: AbortSignal) => filterOptions('/admin/feed/filters/branches', params, page, signal),
  getFeedStaff: (params: { branchId: string; search?: string }, page = 1, signal?: AbortSignal) => filterOptions('/admin/feed/filters/staff', params, page, signal),
  getAdminPosts: async (params: FeedListParams = {}, signal?: AbortSignal) => {
    const page = Math.max(Number(params.page) || 1, 1)
    const limit = Math.max(Number(params.limit) || 10, 1)
    const response = await apiClient.get<any>('/admin/feed/posts', { params: compact({ ...params, page, limit }), signal })
    return pageResult(response, post, page, limit)
  },
  getAdminStories: async (params: FeedListParams = {}, signal?: AbortSignal) => {
    const page = Math.max(Number(params.page) || 1, 1)
    const limit = Math.max(Number(params.limit) || 10, 1)
    const response = await apiClient.get<any>('/admin/feed/stories', { params: compact({ ...params, page, limit }), signal })
    return pageResult(response, story, page, limit)
  },
  updateAdminPost: (id: string, input: Partial<CreatePostInput>) => apiClient.patch<any>(`/admin/feed/posts/${id}`, input).then(unwrap).then(post),
  deleteAdminPost: (id: string) => apiClient.delete(`/admin/feed/posts/${id}`).then(unwrap),
  updateAdminStory: (id: string, input: Partial<CreateStoryInput>) => apiClient.patch<any>(`/admin/feed/stories/${id}`, input).then(unwrap).then(story),
  deleteAdminStory: (id: string) => apiClient.delete(`/admin/feed/stories/${id}`).then(unwrap),
  uploadMedia: async (file: File) => {
    const form = new FormData()
    form.append('media', file, file.name || 'upload')
    // Remove the JSON default for this request so the browser adds the multipart boundary.
    return apiClient.post<{ success: boolean; data: FeedMedia[] }>('/feed/media/upload', form, {
      headers: { 'Content-Type': undefined },
      transformRequest: [(data) => data],
    }).then(unwrap).then(items => {
      if (!items?.length) throw new Error('The server did not return an uploaded media file')
      return media(items[0])
    })
  },
}
