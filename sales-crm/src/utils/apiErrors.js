// Keep business-rule errors separate from token expiry. The API interceptor handles only 401 renewal.
export function getApiErrorMessage(error, fallback = 'Unable to complete this action.') {
  const data = error.response?.data
  if (data?.code === 'ERR_DISCOUNT_LIMIT_EXCEEDED') {
    return `Your discount limit is ${data.maxAllowedDiscount ?? 0}%. Approval is required from ${data.requiredRole || 'a manager'}.`
  }
  const messages = {
    ERR_CANNOT_REASSIGN_SENIOR_LEAD: 'You cannot reassign a lead owned by senior management.',
    ERR_CANNOT_REASSIGN_PEER_LEAD: 'You cannot reassign leads belonging to colleagues.',
    ERR_TERRITORY_MISMATCH: 'The lead and assignee must belong to your region.',
    ERR_LEAD_MUTATION_FORBIDDEN: 'You do not have permission to change this lead.',
  }
  if (messages[data?.code]) return messages[data.code]
  if (error.response?.status === 404) return 'This record is unavailable. It may have been removed or be outside your access.'
  return data?.message || error.message || fallback
}
