import apiClient from '@/lib/api-client'

export type InviteStatus = string

export interface InviteCode {
  id?: string
  code: string
  status: InviteStatus | null
  createdAt: string | null
  expiresAt: string | null
  usedAt: string | null
}

export interface InvitePage {
  items: InviteCode[]
  pagination: {
    page: number
    limit: number
    total: number
    pages: number
  }
}

type RecordValue = Record<string, unknown>

const isRecord = (value: unknown): value is RecordValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const unwrap = (response: unknown): unknown => {
  let payload = response
  while (isRecord(payload) && 'data' in payload && !Array.isArray(payload.data)
    && !('items' in payload) && !('invites' in payload) && !('pagination' in payload)) {
    payload = payload.data
  }
  return payload
}

const optionalString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null

const inviteCodeFrom = (value: unknown, requireId = false): InviteCode => {
  if (!isRecord(value)) throw new Error('The invite API returned an invalid invitation.')
  const code = optionalString(value.code ?? value.inviteCode ?? value.invitationCode ?? value.invite_code ?? value.invitation_code)
  const id = optionalString(value.id ?? value.inviteId ?? value.invite_id)
  if (!code || (requireId && !id)) throw new Error('The invite API returned an incomplete invitation.')
  const status = optionalString(value.status)
  return {
    ...(id ? { id } : {}),
    code,
    status: status?.toUpperCase() ?? null,
    createdAt: optionalString(value.createdAt ?? value.created_at),
    expiresAt: optionalString(value.expiresAt ?? value.expires_at),
    usedAt: optionalString(value.usedAt ?? value.used_at ?? value.usedDate ?? value.used_date ?? value.acceptedAt ?? value.accepted_at),
  }
}

const inviteListFrom = (response: unknown): InvitePage => {
  const payload = unwrap(response)
  if (!isRecord(payload)) throw new Error('The invite API returned an invalid invitation list.')
  const rawItems = Array.isArray(payload.items)
    ? payload.items
    : Array.isArray(payload.invites)
      ? payload.invites
      : Array.isArray(payload.data) ? payload.data : null
  const rawPagination = payload.pagination
  if (!rawItems || !isRecord(rawPagination)) throw new Error('The invite API returned an incomplete invitation list.')

  const page = Number(rawPagination.page)
  const limit = Number(rawPagination.limit)
  const total = Number(rawPagination.total)
  const pages = Number(rawPagination.pages ?? rawPagination.totalPages)
  if (![page, limit, total, pages].every(Number.isFinite) || page < 1 || limit < 1 || total < 0 || pages < 0) {
    throw new Error('The invite API returned invalid pagination details.')
  }

  return {
    items: rawItems.map((item) => inviteCodeFrom(item, true)),
    pagination: { page, limit, total, pages },
  }
}

export const inviteService = {
  generate: async (): Promise<InviteCode> => {
    const response = await apiClient.post('/invites/generate', {})
    const payload = unwrap(response.data)
    const invitation = isRecord(payload) && isRecord(payload.invite)
      ? payload.invite
      : isRecord(payload) && isRecord(payload.invitation) ? payload.invitation : payload
    return inviteCodeFrom(invitation)
  },
  list: async (params: { page: number; limit: number; status?: string }, signal?: AbortSignal): Promise<InvitePage> => {
    const response = await apiClient.get('/invites', { params, signal })
    return inviteListFrom(response.data)
  },
  validate: async (code: string, signal?: AbortSignal): Promise<unknown> => {
    const response = await apiClient.post('/invites/validate', { code }, { signal })
    return unwrap(response.data)
  },
  accept: async (code: string): Promise<unknown> => {
    const response = await apiClient.post('/invites/accept', { code })
    return unwrap(response.data)
  },
  revoke: async (id: string): Promise<unknown> => {
    const response = await apiClient.patch(`/invites/${encodeURIComponent(id)}/revoke`, {})
    return unwrap(response.data)
  },
}
