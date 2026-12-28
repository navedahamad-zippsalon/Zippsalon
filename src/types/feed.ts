export type FeedMedia = { url: string; type: 'IMAGE' | 'VIDEO'; name?: string; thumbnailUrl?: string; fileName?: string; mimeType?: string; fileSize?: number }

export interface FeedUser {
  id: string
  name: string
  avatarUrl?: string
}

export interface FeedPost {
  id: string
  author: FeedUser
  caption?: string | null
  media: FeedMedia[]
  createdAt: string
  likeCount: number
  commentCount: number
  shareCount: number
  viewCount: number
  isLiked?: boolean
  status?: string
  visibility?: 'PUBLIC' | 'SALON' | 'BRANCH' | 'PRIVATE'
  salon?: { id: string; name: string }
  branch?: { id: string; name: string }
  vendor?: { id: string; name: string }
  staff?: { id: string; name: string }
  city?: { id: string; name: string }
  shareUrl?: string
  publicUrl?: string
  slug?: string
  publicId?: string
}

export interface FeedStory {
  id: string
  author: FeedUser
  media: FeedMedia[]
  caption?: string | null
  createdAt: string
  expiresAt?: string
  status?: string
  viewed?: boolean
  salon?: { id: string; name: string }
  branch?: { id: string; name: string }
  vendor?: { id: string; name: string }
  staff?: { id: string; name: string }
  city?: { id: string; name: string }
  shareUrl?: string
  publicUrl?: string
  slug?: string
  publicId?: string
}

export interface FeedComment {
  id: string
  postId: string
  author: FeedUser
  message: string
  createdAt: string
}

export interface FeedListParams {
  page?: number
  limit?: number
  status?: string
  countryId?: string
  cityId?: string
  vendorId?: string
  salonId?: string
  branchId?: string
  staffId?: string
  search?: string
  fromDate?: string
  toDate?: string
}
export interface FeedFilterOption { id: string; name: string; [key: string]: unknown }
export interface FeedFilterOptionPage { items: FeedFilterOption[]; hasMore: boolean; nextPage?: number }
export interface FeedStatusOption { value: string; label: string }
export interface FeedFiltersResponse {
  countries: FeedFilterOption[]
  cities: FeedFilterOption[]
  vendors: FeedFilterOption[]
  salons: FeedFilterOption[]
  branches: FeedFilterOption[]
  staff: FeedFilterOption[]
  statuses: FeedStatusOption[]
}
export interface FeedPagination {
  page: number
  limit: number
  total: number
  totalPages: number
  hasNextPage: boolean
  hasPreviousPage: boolean
}
export interface FeedPage<T> { items: T[]; pagination: FeedPagination }
export interface CreatePostInput { caption?: string | null; media?: FeedMedia[]; salonId: string; branchId?: string | null; visibility?: 'PUBLIC' | 'SALON' | 'BRANCH' | 'PRIVATE'; status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' }
export interface CreateStoryInput { caption?: string | null; media: FeedMedia[]; salonId: string; branchId?: string | null }
