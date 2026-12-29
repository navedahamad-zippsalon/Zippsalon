/**
 * Role-based discount authorization matrix.
 * Enforces enterprise pricing governance and prevents margin erosion.
 */
export const ROLE_DISCOUNT_LIMITS = {
  FOUNDER: 100,
  ADMIN: 100,
  SALES_HEAD: 30,
  REGIONAL_SALES_MANAGER: 20,
};

export const DEFAULT_DISCOUNT_LIMIT = 10;

/**
 * Returns the maximum discount percentage a role can authorize on their own.
 */
export const getRoleDiscountLimit = (role) => {
  if (!role) return DEFAULT_DISCOUNT_LIMIT;
  return ROLE_DISCOUNT_LIMITS[role] ?? DEFAULT_DISCOUNT_LIMIT;
};

/**
 * Determines which leadership role must approve a given discount percentage.
 */
export const getRequiredApprovalRole = (discountPercent) => {
  if (discountPercent <= 10) return null;
  if (discountPercent <= 20) return "REGIONAL_SALES_MANAGER";
  if (discountPercent <= 30) return "SALES_HEAD";
  return "FOUNDER";
};

/**
 * Validates whether a user has authority to apply or approve a discount amount.
 * @param {Object} options
 * @param {Object} options.user Current authenticated user
 * @param {number} options.amount Proposal gross amount
 * @param {number} options.discount Proposal discount amount
 * @returns {{ allowed: boolean, status?: number, discountPercent: number, userLimit: number, requiredRole?: string, message?: string }}
 */
export const validateDiscountAuthority = ({ user, amount, discount }) => {
  const numAmount = Number(amount || 0);
  const numDiscount = Number(discount || 0);

  if (numDiscount <= 0 || numAmount <= 0) {
    return { allowed: true, discountPercent: 0, userLimit: 100 };
  }

  const discountPercent = (numDiscount / numAmount) * 100;
  const userRole = user?.role || "SALES_EXECUTIVE";
  const userLimit = getRoleDiscountLimit(userRole);

  // Allow floating point tolerance (0.001%)
  if (discountPercent > userLimit + 0.001) {
    const requiredRole = getRequiredApprovalRole(discountPercent);
    const formattedRole = requiredRole
      ? requiredRole.replace(/_/g, " ")
      : "Management";

    return {
      allowed: false,
      status: 403,
      discountPercent: Number(discountPercent.toFixed(1)),
      userLimit,
      requiredRole,
      message: `Discount of ${discountPercent.toFixed(1)}% exceeds your role limit (${userLimit}%). Requires ${formattedRole} approval.`,
    };
  }

  return {
    allowed: true,
    discountPercent: Number(discountPercent.toFixed(1)),
    userLimit,
  };
};

