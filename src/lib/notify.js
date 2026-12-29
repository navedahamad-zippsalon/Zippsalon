
// One small helper that other controllers call to create notifications.
// It never throws: if saving a notification fails, the real action
// (assigning a lead, signing a proposal...) still succeeds.
import prisma from "./prisma.js";

/**
 * Create the same notification for one or more people.
 *
 * notifyUsers([userId, ...], { type, title, subtitle, entityType, entityId }, actorId)
 *
 * - userIds    people who should be told (null/undefined and duplicates are ignored)
 * - payload    type      short code, e.g. "lead_assigned"
 *              title     the main line shown in the bell dropdown
 *              subtitle  the smaller line (optional), e.g. the salon name
 *              entityType + entityId  what to open when it is clicked (optional),
 *                        e.g. "lead" + the lead id
 * - actorId    the person who did the action. They are never notified
 *              about their own action.
 */
export const notifyUsers = async (userIds, payload, actorId = null) => {
  try {
    const recipients = [...new Set(userIds.filter(Boolean))].filter(
      (userId) => userId !== actorId,
    );

    if (recipients.length === 0) return;

    await prisma.notification.createMany({
      data: recipients.map((userId) => ({ userId, ...payload })),
    });
  } catch (error) {
    console.error("Could not create notification:", error);
  }
};

/**
 * Notify all active Founders and Admins
 * @param {Object} payload { type, title, subtitle, entityType, entityId }
 * @param {string|null} actorId
 */
export const notifyFounders = async (payload, actorId = null) => {
  try {
    const founders = await prisma.user.findMany({
      where: {
        role: { in: ["FOUNDER", "ADMIN"] },
        isActive: true,
      },
      select: { id: true },
    });

    const founderIds = founders.map((f) => f.id);
    await notifyUsers(founderIds, payload, actorId);
  } catch (error) {
    console.error("Could not notify founders:", error);
  }
};