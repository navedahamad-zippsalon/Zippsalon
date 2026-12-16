import { prisma } from "../../infrastructure/database/prisma";
import { Prisma } from "@prisma/client";
import { publishNotificationNew } from "../../infrastructure/realtime/slot-socket";
import { MockPushProvider, PushProvider, PushMessage } from "./push-provider";
import { languageFromDatabase, translationService, TranslationVariables } from "../i18n/i18n.translations";

type NotifyInput = {
  type: string;
  title: string;
  body: string;
  titleKey?: string;
  bodyKey?: string;
  variables?: TranslationVariables;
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
    const users = input.titleKey || input.bodyKey
      ? await prisma.user.findMany({
        where: { id: { in: uniqueUserIds } },
        select: { id: true, preferredLanguage: true },
      })
      : [];
    const languageByUserId = new Map(users.map((user) => [user.id, languageFromDatabase(user.preferredLanguage)]));
    const localized = uniqueUserIds.map((userId) => {
      const language = languageByUserId.get(userId) ?? "en";
      return {
        userId,
        title: input.titleKey
          ? translationService.translate(input.titleKey, language, input.variables, input.title)
          : input.title,
        body: input.bodyKey
          ? translationService.translate(input.bodyKey, language, input.variables, input.body)
          : input.body,
      };
    });
    const groups = new Map<string, typeof localized>();
    for (const recipient of localized) {
      const key = JSON.stringify([recipient.title, recipient.body]);
      const group = groups.get(key) ?? [];
      group.push(recipient);
      groups.set(key, group);
    }

    const created: Awaited<ReturnType<typeof prisma.notification.findMany>> = [];
    let count = 0;
    for (const recipients of groups.values()) {
      const { title, body } = recipients[0];
      const ids = recipients.map(({ userId }) => userId);
      const rows = await prisma.notification.createMany({
        data: recipients.map(({ userId }) => ({
          userId,
          salonId: input.salonId ?? null,
          type: input.type,
          title,
          body,
          data: input.data ? (input.data as Prisma.JsonObject) : undefined,
        })),
      });
      count += rows.count;
      created.push(...await prisma.notification.findMany({
        where: {
          userId: { in: ids },
          type: input.type,
          title,
          body,
          readAt: null,
        },
        orderBy: { createdAt: "desc" },
        take: ids.length,
      }));
    }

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
          title: notification.title,
          body: notification.body,
          data: input.data,
        } satisfies PushMessage),
      ));
    }));
    return { count, notifications: created };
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
