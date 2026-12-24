// Permission keys decide which actions exist. These extra rules decide which records can be changed.
export const ROLE_RANK = {
  FOUNDER: 100, ADMIN: 90, SALES_HEAD: 80, REGIONAL_SALES_MANAGER: 60,
  SALES_EXECUTIVE: 40, EXEC: 40, BUSINESS_DEVELOPMENT_EXECUTIVE: 40,
  INSIDE_SALES_EXECUTIVE: 35, PARTNER_MANAGER: 30, CUSTOMER_SUCCESS: 20,
  QUALITY_CHECKER: 20,
}

export const DISCOUNT_LIMITS = {
  FOUNDER: 100, ADMIN: 100, SALES_HEAD: 50, REGIONAL_SALES_MANAGER: 20,
  SALES_EXECUTIVE: 10, EXEC: 10, BUSINESS_DEVELOPMENT_EXECUTIVE: 10,
  INSIDE_SALES_EXECUTIVE: 0, PARTNER_MANAGER: 0, CUSTOMER_SUCCESS: 0,
  QUALITY_CHECKER: 0,
}

export function getRoleRank(user) {
  return ROLE_RANK[user?.role] || 0
}

export function canEditUser(currentUser, targetUser) {
  if (targetUser?.role === 'QUALITY_CHECKER') return ['FOUNDER', 'ADMIN'].includes(currentUser?.role)
  return getRoleRank(currentUser) >= 100 || getRoleRank(currentUser) >= getRoleRank(targetUser)
}

export function canAssignUserRole(currentUser, role) {
  // QC accounts are managed by Founder and Admin, outside the sales hierarchy.
  if (role === 'QUALITY_CHECKER') return ['FOUNDER', 'ADMIN'].includes(currentUser?.role)
  return getRoleRank(currentUser) >= 100 || (ROLE_RANK[role] || 0) < getRoleRank(currentUser)
}

// Missing owner details are left to the backend, rather than guessing another user's rank.
export function getLeadMutationError(user, lead) {
  if (!lead || !user) return ''
  if (lead.qcLocked) return 'This lead is locked after submission to QC. Editing is available only after QC declines it.'
  const rank = getRoleRank(user)
  if (rank >= 90) return ''
  const ownerId = lead.execId || lead.exec?.id
  if (ownerId && ownerId !== user.id && rank <= 40) return 'You cannot change leads owned by another representative.'
  if (lead.exec?.role && getRoleRank(lead.exec) > rank) return 'You cannot change a lead owned by senior management.'
  return ''
}

export function getLeadAssignmentError(user, lead, candidate) {
  const mutationError = getLeadMutationError(user, lead)
  if (mutationError) return mutationError
  if (getRoleRank(user) >= 90) return ''
  if (candidate?.role && getRoleRank(candidate) > getRoleRank(user)) return 'You cannot assign a lead to a senior role.'
  if (user?.role === 'REGIONAL_SALES_MANAGER' && user.region) {
    const leadRegion = lead?.city?.label || lead?.city?.region
    if ((leadRegion && leadRegion !== user.region) || (candidate?.region && candidate.region !== user.region)) {
      return 'Lead and assignee must belong to your region.'
    }
  }
  return ''
}

// The existing API uses monetary amounts, so convert discount to a percentage only for this check.
export function getDiscountPercent(amount, discount) {
  return Number(amount) > 0 ? Number(discount) / Number(amount) * 100 : 0
}
