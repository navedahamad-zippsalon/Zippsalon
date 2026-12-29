import prisma from "../lib/prisma.js";
import { isUuid, fail } from "../lib/helpers.js";

// ---------------------------------------------------------------
// SETTINGS
// ---------------------------------------------------------------

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 50;

// What we send back for each notification (the Notification model in schema.prisma)
const notificationSelect = {
  id: true,
  type: true,
  title: true,
  subtitle: true,
  read: true,
  entityType: true, // what to open when it is clicked, e.g. "lead"
  entityId: true, //   ...and its id
  createdAt: true,
};

// Every notification belongs to one person. All queries below start from
// "userId = the logged-in user", so nobody can read or change someone else's.
const countUnread = (userId) =>
  prisma.notification.count({ where: { userId, read: false } });

// ---------------------------------------------------------------
// 9.1  GET /api/notifications
// ?unread=true   only unread ones
// ?unread=false  only read ones
// (nothing)      all of them
// ?page=1&limit=10
// meta.unreadCount is the number for the bell badge.
// ---------------------------------------------------------------
export const getNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { unread } = req.query;

    if (unread !== undefined && !["true", "false"].includes(unread)) {
      return fail(res, 400, "unread must be true or false");
    }

    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(
      MAX_LIMIT,
      Math.max(1, Number.parseInt(req.query.limit, 10) || DEFAULT_LIMIT),
    );

    const where = { userId };
    if (unread === "true") where.read = false;
    if (unread === "false") where.read = true;

    const [notifications, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        select: notificationSelect,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where }),
      countUnread(userId),
    ]);

    return res.status(200).json({
      success: true,
      data: notifications,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        unreadCount,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 9.2  PUT /api/notifications/read-all
// ---------------------------------------------------------------
export const markAllRead = async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({
      where: { userId: req.user.id, read: false },
      data: { read: true },
    });

    return res.status(200).json({
      success: true,
      data: { updated: result.count },
      meta: { unreadCount: 0 },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 9.3  PUT /api/notifications/:id/read
// Marking one that is already read is fine (nothing changes).
// ---------------------------------------------------------------
export const markRead = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return fail(res, 404, "Notification not found");

    // "not found" also covers someone else's notification: we never reveal it exists
    const existing = await prisma.notification.findFirst({
      where: { id, userId: req.user.id },
      select: { id: true },
    });
    if (!existing) return fail(res, 404, "Notification not found");

    const notification = await prisma.notification.update({
      where: { id },
      data: { read: true },
      select: notificationSelect,
    });

    return res.status(200).json({
      success: true,
      data: notification,
      meta: { unreadCount: await countUnread(req.user.id) },
    });
  } catch (error) {
    return next(error);
  }
};

// ---------------------------------------------------------------
// 9.4  DELETE /api/notifications/:id   (dismiss)
// ---------------------------------------------------------------
export const deleteNotification = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!isUuid(id)) return fail(res, 404, "Notification not found");

    const existing = await prisma.notification.findFirst({
      where: { id, userId: req.user.id },
      select: { id: true },
    });
    if (!existing) return fail(res, 404, "Notification not found");

    await prisma.notification.delete({ where: { id } });

    return res.status(200).json({
      success: true,
      data: { message: "Notification deleted successfully" },
      meta: { unreadCount: await countUnread(req.user.id) },
    });
  } catch (error) {
    return next(error);
  }
};