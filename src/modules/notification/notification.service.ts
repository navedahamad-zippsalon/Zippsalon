import { prisma } from "../../infrastructure/database/prisma";
import { Prisma } from "@prisma/client";
import { publishNotificationNew } from "../../infrastructure/realtime/slot-socket";
import { MockPushProvider, PushProvider, PushMessage } from "./push-provider";

type NotifyInput = {
  type: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  salonId?: string;
};

const pushProvider: PushProvider =
  process.env.FCM_PROVIDER === "mock" || process.env.NODE_ENV !== "production"
    ? new MockPushProvider()
    : new MockPushProvider();

export const notificationService = {
  async notify(userIds: string[], input: NotifyInput) {
    const uniqueUserIds = [...new Set(userIds)];
    if (!uniqueUserIds.length) return [];
    const rows = await prisma.notification.createMany({
      data: uniqueUserIds.map((userId) => ({
        userId,
        salonId: input.salonId ?? null,
        type: input.type,
        title: input.title,
        body: input.body,
        data: input.data ? (input.data as Prisma.JsonObject) : undefined,
      })),
    });
    const created = await prisma.notification.findMany({
      where: {
        userId: { in: uniqueUserIds },
        type: input.type,
        title: input.title,
        body: input.body,
        readAt: null,
      },
      orderBy: { createdAt: "desc" },
      take: uniqueUserIds.length,
    });
    await Promise.all(uniqueUserIds.map(async (userId) => {
      const notification = created.find((row) => row.userId === userId);
      if (!notification) return;
      publishNotificationNew(userId, {
        id: notification.id,
        type: notification.type,
        title: notification.title,
        body: notification.body,
        data: notification.data,
        readAt: notification.readAt,
        createdAt: notification.createdAt,
      });
      const tokens = await prisma.devicePushToken.findMany({
        where: { userId, appVariant: "partner" },
        select: { token: true },
      });
      await Promise.all(tokens.map((row) =>
        pushProvider.send({
          userId,
          token: row.token,
          title: input.title,
          body: input.body,
          data: input.data,
        } satisfies PushMessage),
      ));
    }));
    return { count: rows.count, notifications: created };
  },

  async list(userId: string, unreadOnly: boolean, page: number, limit: number) {
    const where = { userId, ...(unreadOnly ? { readAt: null } : {}) };
    const [data, total, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.notification.count({ where }),
      prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return {
      data,
      meta: { page, limit, total, unreadCount },
      unreadCount,
    };
  },

  async markRead(userId: string, notificationId: string) {
    const updated = await prisma.notification.updateMany({
      where: { id: notificationId, userId },
      data: { readAt: new Date() },
    });
    if (!updated.count) throw { status: 404, code: "NOTIFICATION_NOT_FOUND", message: "Notification not found." };
    return prisma.notification.findUnique({ where: { id: notificationId } });
  },

  async markAllRead(userId: string) {
    return prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  },

  async pushTokenUpsert(userId: string, token: string, platform: "ANDROID" | "IOS" | "WEB") {
    return prisma.devicePushToken.upsert({
      where: { token },
      create: { userId, token, platform, appVariant: "partner", lastSeenAt: new Date() },
      update: { userId, platform, appVariant: "partner", lastSeenAt: new Date() },
    });
  },

  async pushTokenDelete(userId: string, token: string) {
    return prisma.devicePushToken.deleteMany({ where: { userId, token } });
  },
};
