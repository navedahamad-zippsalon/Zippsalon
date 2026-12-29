/**
 * Data Visibility & Access Isolation Engine.
 * Enforces role-based, ownership-based, and territorial data boundaries
 * across Leads, Tasks, Proposals, and Dashboard views.
 */

export const GLOBAL_VISIBILITY_ROLES = ["FOUNDER", "ADMIN", "SALES_HEAD"];

/**
 * Builds Prisma 'where' condition for scoping Lead visibility.
 * - FOUNDER, ADMIN, SALES_HEAD: Global organization-wide access.
 * - REGIONAL_SALES_MANAGER: Scoped to their regional territory + own leads.
 * - Frontline Reps with assigned territory: Scoped to their assigned leads + regional unassigned pool.
 * - Global/unrestricted users: Global visibility.
 */
export const buildLeadScope = (user) => {
  if (!user) return {};

  const role = user.role;
  if (GLOBAL_VISIBILITY_ROLES.includes(role)) {
    return {};
  }

  if (role === "REGIONAL_SALES_MANAGER" && user.region) {
    return {
      OR: [
        { city: { label: user.region } },
        { execId: user.id },
        { execId: null },
      ],
    };
  }

  // Frontline reps with designated region (Sales Executive, BDE, Inside Sales)
  if (
    user.region &&
    [
      "SALES_EXECUTIVE",
      "INSIDE_SALES_EXECUTIVE",
      "BUSINESS_DEVELOPMENT_EXECUTIVE",
      "PARTNER_MANAGER",
    ].includes(role)
  ) {
    return {
      OR: [
        { execId: user.id },
        { execId: null, city: { label: user.region } },
      ],
    };
  }

  return {};
};

/**
 * Builds Prisma 'where' condition for scoping Task visibility.
 * - Superusers: All tasks.
 * - RSMs: Tasks in their territory or assigned to them.
 * - Reps with region: Tasks in their territory or assigned to them.
 */
export const buildTaskScope = (user) => {
  if (!user) return {};

  const role = user.role;
  if (GLOBAL_VISIBILITY_ROLES.includes(role)) {
    return {};
  }

  if (role === "REGIONAL_SALES_MANAGER" && user.region) {
    return {
      OR: [
        { assigneeId: user.id },
        { lead: { city: { label: user.region } } },
        { leadId: null },
      ],
    };
  }

  if (user.region && user.id) {
    return {
      OR: [
        { assigneeId: user.id },
        { lead: { city: { label: user.region } } },
        { lead: { execId: user.id } },
      ],
    };
  }

  return {};
};

/**
 * Builds Prisma 'where' condition for scoping Proposal visibility.
 * - Superusers: All proposals.
 * - RSMs & Reps with territory: Proposals in their territory or created by them.
 */
export const buildProposalScope = (user) => {
  if (!user) return {};

  const role = user.role;
  if (GLOBAL_VISIBILITY_ROLES.includes(role)) {
    return {};
  }

  if (role === "REGIONAL_SALES_MANAGER" && user.region) {
    return {
      OR: [
        { createdById: user.id },
        { lead: { city: { label: user.region } } },
        { lead: { execId: user.id } },
      ],
    };
  }

  if (user.region && user.id) {
    return {
      OR: [
        { createdById: user.id },
        { lead: { city: { label: user.region } } },
        { lead: { execId: user.id } },
      ],
    };
  }

  return {};
};

/**
 * Validates whether a user is allowed to access a specific lead instance.
 */
export const canUserAccessLead = (user, lead) => {
  if (!user || !lead) return false;
  if (GLOBAL_VISIBILITY_ROLES.includes(user.role)) return true;

  if (user.role === "REGIONAL_SALES_MANAGER") {
    if (!user.region) return true;
    if (lead.city?.label === user.region) return true;
    if (lead.execId === user.id) return true;
    if (!lead.execId) return true;
    return false;
  }

  if (user.region) {
    if (lead.execId === user.id) return true;
    if (!lead.execId && (!lead.city || lead.city.label === user.region)) return true;
    return false;
  }

  // Frontline reps can view their own leads, unassigned leads
  if (lead.execId === user.id || !lead.execId) return true;

  return false;
};

/**
 * Validates whether a user is allowed to access a specific task instance.
 */
export const canUserAccessTask = (user, task) => {
  if (!user || !task) return false;
  if (GLOBAL_VISIBILITY_ROLES.includes(user.role)) return true;

  if (task.assigneeId === user.id) return true;
  if (!task.assigneeId) return true;
  if (task.lead && canUserAccessLead(user, task.lead)) return true;

  return false;
};

/**
 * Validates whether a user is allowed to access a specific proposal instance.
 */
export const canUserAccessProposal = (user, proposal) => {
  if (!user || !proposal) return false;
  if (GLOBAL_VISIBILITY_ROLES.includes(user.role)) return true;

  if (proposal.createdById === user.id) return true;
  if (proposal.lead && canUserAccessLead(user, proposal.lead)) return true;

  return false;
};

/**
 * Builds Prisma 'where' condition for scoping Target (quota) visibility by user hierarchy.
 * - FOUNDER, ADMIN, SALES_HEAD: Company-wide targets.
 * - REGIONAL_SALES_MANAGER with region: Targets for all active users in their assigned region.
 * - Frontline reps (SALES_EXECUTIVE, etc.): Strictly their own target (userId: user.id).
 */
export const buildTargetScope = (user) => {
  if (!user) return { user: { isActive: true } };

  const role = user.role;
  if (GLOBAL_VISIBILITY_ROLES.includes(role)) {
    return { user: { isActive: true } };
  }

  if (role === "REGIONAL_SALES_MANAGER" && user.region) {
    return {
      user: {
        region: user.region,
        isActive: true,
      },
    };
  }

  if (user.id) {
    return {
      userId: user.id,
      user: { isActive: true },
    };
  }

  return { user: { isActive: true } };
};

