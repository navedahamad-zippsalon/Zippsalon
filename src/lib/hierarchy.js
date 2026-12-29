// Hierarchy-Based Access Control (HBAC) & Power Rank Matrix
// Defines organizational authority, mutability locks, territory boundaries, and discount limits.

export const ROLE_RANK = {
  FOUNDER: 100,
  ADMIN: 90,
  SALES_HEAD: 80,
  REGIONAL_SALES_MANAGER: 60,
  SALES_EXECUTIVE: 40,
  EXEC: 40, // Test fixture alias
  BUSINESS_DEVELOPMENT_EXECUTIVE: 40,
  INSIDE_SALES_EXECUTIVE: 35,
  PARTNER_MANAGER: 30,
  CUSTOMER_SUCCESS: 20,
  QUALITY_CHECKER: 20,
};

export const DISCOUNT_LIMITS = {
  SALES_EXECUTIVE: 10,
  BUSINESS_DEVELOPMENT_EXECUTIVE: 10,
  INSIDE_SALES_EXECUTIVE: 0,
  PARTNER_MANAGER: 0,
  CUSTOMER_SUCCESS: 0,
  QUALITY_CHECKER: 0,
  REGIONAL_SALES_MANAGER: 20,
  SALES_HEAD: 50,
  FOUNDER: 100,
  ADMIN: 100,
};

export const getRoleRank = (role) => {
  if (!role) return 0;
  return ROLE_RANK[role] ?? 0;
};

export const isSuperUser = (user) => {
  const rank = getRoleRank(user?.role);
  return rank >= 90; // FOUNDER or ADMIN
};

/**
 * Validates whether currentUser has the hierarchical authority to assign or reassign a lead.
 *
 * Enforcement Rules:
 * 1. Superuser Bypass: FOUNDER and ADMIN have global, unrestricted assignment rights.
 * 2. Sales Head Authority: Can reassign any subordinate's lead (rank < 80) nationally.
 * 3. Senior Lock (Anti-Usurpation): A user can NEVER reassign a lead owned by someone senior to them.
 * 4. Downward Assignment: A user cannot assign a lead to a user of higher rank.
 * 5. Frontline Peer Protection: Frontline reps (rank <= 40) cannot take/reassign leads owned by peers.
 * 6. Territory Isolation: Regional Sales Managers can only reassign leads within their region to reps within their region.
 */
export const validateLeadAssignment = ({
  currentUser,
  currentOwner,
  targetAssignee,
  leadCity,
}) => {
  if (!currentUser) {
    return { allowed: false, message: "Authentication required", status: 401 };
  }

  const userRank = getRoleRank(currentUser.role);

  // 1. Superuser bypass
  if (userRank >= 90) {
    return { allowed: true };
  }

  // 2. Downward assignment check: Cannot assign to someone senior
  if (targetAssignee) {
    const targetRank = getRoleRank(targetAssignee.role);
    if (targetRank > userRank) {
      return {
        allowed: false,
        message: "Cannot assign a lead to a senior role",
        status: 403,
      };
    }
  }

  // 3. Senior Lock & Peer Reassignment check:
  if (currentOwner && currentOwner.id !== currentUser.id) {
    const ownerRank = getRoleRank(currentOwner.role);

    // Cannot reassign a senior's lead
    if (ownerRank > userRank) {
      return {
        allowed: false,
        message: "Cannot reassign a lead owned by a senior",
        status: 403,
      };
    }

    // Frontline reps (rank <= 40) cannot reassign active leads of their peers
    if (userRank <= 40 && ownerRank >= userRank) {
      return {
        allowed: false,
        message: "Frontline representatives cannot reassign peer leads",
        status: 403,
      };
    }
  }

  // 4. Territory / Regional Fencing (for REGIONAL_SALES_MANAGER):
  if (currentUser.role === "REGIONAL_SALES_MANAGER" && currentUser.region) {
    const leadRegion = leadCity?.label || leadCity?.region || null;
    if (leadRegion && leadRegion !== currentUser.region) {
      return {
        allowed: false,
        message: `Territory boundary exceeded: Lead is in ${leadRegion}, but your scope is ${currentUser.region}`,
        status: 403,
      };
    }
    if (targetAssignee?.region && targetAssignee.region !== currentUser.region) {
      return {
        allowed: false,
        message: `Territory boundary exceeded: Target assignee is in ${targetAssignee.region}, but your scope is ${currentUser.region}`,
        status: 403,
      };
    }
  }

  return { allowed: true };
};

/**
 * Validates whether currentUser has authority to assign a task to targetAssignee.
 *
 * Rules:
 * 1. Superusers (Founder, Admin: rank >= 90) have unrestricted task assignment rights.
 * 2. Downward Assignment: A user CANNOT assign a task to someone with a higher role rank (senior).
 */
export const validateTaskAssignment = ({ currentUser, targetAssignee }) => {
  if (!currentUser?.role || !targetAssignee?.role) {
    return { allowed: true };
  }

  const userRank = getRoleRank(currentUser.role);

  // 1. Superuser bypass (FOUNDER, ADMIN)
  if (userRank >= 90) {
    return { allowed: true };
  }

  // 2. Downward assignment check: Cannot assign a task to someone senior
  const targetRank = getRoleRank(targetAssignee.role);
  if (targetRank > userRank) {
    return {
      allowed: false,
      message: "Cannot assign a task to a senior role",
      status: 403,
    };
  }

  return { allowed: true };
};

/**
 * Validates whether currentUser has authority to modify or transition stages of a lead.
 *
 * Rules:
 * 1. Superusers (Founder, Admin) can edit any lead.
 * 2. Sales Head can edit any lead.
 * 3. Regional Sales Manager can edit leads within their territory or owned by their regional team.
 * 4. Frontline reps can only modify leads they personally own (or unassigned leads they are working on).
 */
export const validateLeadModification = ({
  currentUser,
  currentOwnerId,
  currentOwnerRole,
  leadCity,
}) => {
  if (!currentUser) {
    return { allowed: false, message: "Authentication required", status: 401 };
  }

  const userRank = getRoleRank(currentUser.role);

  // Superusers & Sales Head have global modification authority
  if (userRank >= 80) {
    return { allowed: true };
  }

  // If rep owns the lead, they are authorized to update it
  if (currentOwnerId && currentOwnerId === currentUser.id) {
    return { allowed: true };
  }

  // If lead is unassigned and rep is claiming / editing
  if (!currentOwnerId) {
    return { allowed: true };
  }

  // Senior Lock: Cannot modify a lead owned by someone senior
  const ownerRank = getRoleRank(currentOwnerRole);
  if (ownerRank > userRank) {
    return {
      allowed: false,
      message: "Cannot modify a lead owned by a senior executive",
      status: 403,
    };
  }

  // Frontline reps cannot modify another rep's lead
  if (userRank <= 40 && currentOwnerId !== currentUser.id) {
    return {
      allowed: false,
      message: "You can only modify leads assigned to you",
      status: 403,
    };
  }

  // Regional Sales Manager territory check
  if (currentUser.role === "REGIONAL_SALES_MANAGER" && currentUser.region) {
    const leadRegion = leadCity?.label || leadCity?.region || null;
    if (leadRegion && leadRegion !== currentUser.region) {
      return {
        allowed: false,
        message: `Territory boundary exceeded: Lead is in ${leadRegion}, but your scope is ${currentUser.region}`,
        status: 403,
      };
    }
  }

  return { allowed: true };
};
