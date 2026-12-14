import type { Server as HttpServer } from "node:http";
import jwt from "jsonwebtoken";
import { Server, Socket } from "socket.io";
import { z } from "zod";
import { env } from "../../config/env";
import logger from "../logger/logger";
import { prisma } from "../database/prisma";

type SocketIdentity = {
  userId: string;
  roles: string[];
  staffMemberships: Array<{ id: string; salonId: string }>;
};

type SlotAvailabilityChange = {
  salonId: string;
  branchId?: string | null;
  staffId?: string | null;
  date: string;
  startTime?: string;
  endTime?: string;
  status?: string;
};

type BookingSlotChange = SlotAvailabilityChange & {
  bookingId: string;
  staffId: string;
  startAt: Date;
  endAt: Date;
  status: "PENDING" | "CONFIRMED" | "CHECKED_IN" | "IN_PROGRESS" | "DONE" | "CANCELLED" | "NO_SHOW";
};

type Ack = (response: Record<string, unknown>) => void;
export type SlotSocketActor = { userId: string; roles: string[] };
type AvailabilityRequest = z.infer<typeof availabilityRequestSchema>;
type StaffAvailabilityUpdate = z.infer<typeof staffAvailabilityUpdateSchema>;

export type SlotRealtimeDependencies = {
  getAvailabilitySnapshot: (request: AvailabilityRequest) => Promise<unknown>;
  updateStaffAvailability: (actor: SlotSocketActor, input: StaffAvailabilityUpdate) => Promise<unknown>;
};

const subscriptionSchema = z.object({
  salonIds: z.array(z.string().uuid()).max(10).optional(),
  branchIds: z.array(z.string().uuid()).max(20).optional(),
  staffIds: z.array(z.string().uuid()).max(50).optional(),
  bookingIds: z.array(z.string().uuid()).max(50).optional(),
  dateRooms: z.array(z.object({
    salonId: z.string().uuid(),
    branchId: z.string().uuid().optional(),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
      const date = new Date(`${value}T00:00:00.000Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    }),
  }).strict()).max(50).optional(),
  global: z.boolean().optional(),
}).strict().refine((value) =>
  Boolean(value.global)
  || Boolean(value.salonIds?.length || value.branchIds?.length || value.staffIds?.length || value.bookingIds?.length || value.dateRooms?.length),
  { message: "At least one valid room is required." },
);

const availabilityRequestSchema = z.object({
  slug: z.string().trim().min(1).max(200),
  branchId: z.string().uuid().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }),
  serviceIds: z.array(z.string().uuid()).min(1).max(20).refine((values) => new Set(values).size === values.length),
  staffId: z.union([z.string().uuid(), z.enum(["ANY", "ANY_AVAILABLE"])]).optional(),
}).strict();

const staffAvailabilityUpdateSchema = z.object({
  slotId: z.string().min(1).max(1000),
  status: z.enum(["BUSY", "AVAILABLE"]),
  reason: z.string().trim().max(200).optional(),
}).strict();

let io: Server | undefined;
let realtimeEnabled = env.SLOT_REALTIME_ENABLED;

const salonRoom = (id: string) => `salon:${id}`;
const branchRoom = (id: string) => `branch:${id}`;
const staffRoom = (id: string) => `staff:${id}`;
const bookingRoom = (id: string) => `booking:${id}`;
const availabilityDateRoom = (salonId: string, branchId: string | null | undefined, date: string) =>
  `salon:${salonId}:branch:${branchId ?? "all"}:date:${date}`;
const isAdmin = (roles: string[]) => roles.includes("ADMIN") || roles.includes("SUPER_ADMIN");
const isSuperAdmin = (roles: string[]) => roles.includes("SUPER_ADMIN");

function acknowledge(socket: Socket, ack: unknown, result: Record<string, unknown>) {
  if (typeof ack === "function") {
    (ack as Ack)(result);
  } else if (result.success === false) {
    socket.emit("slot:error", result);
  }
}

function asSocketError(error: unknown, fallbackCode: string) {
  const candidate = error as { code?: unknown; message?: unknown; status?: unknown };
  const code = typeof candidate?.code === "string" ? candidate.code : fallbackCode;
  const message = typeof candidate?.message === "string" ? candidate.message : "The slot operation could not be completed.";
  return { success: false, code, message, ...(typeof candidate?.status === "number" ? { status: candidate.status } : {}) };
}

function socketToken(socket: Socket) {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === "string" && authToken.trim()) return authToken.trim();
  const authorization = socket.handshake.headers.authorization;
  if (typeof authorization === "string" && authorization.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length).trim();
  }
  return "";
}

async function authenticateSocket(socket: Socket) {
  const token = socketToken(socket);
  if (!token) throw new Error("Missing bearer token.");
  const decoded = jwt.verify(token, env.JWT_SECRET);
  if (!decoded || typeof decoded !== "object" || typeof decoded.userId !== "string") {
    throw new Error("Invalid bearer token.");
  }
  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    select: {
      id: true,
      isActive: true,
      roles: { where: { role: { isActive: true } }, select: { role: { select: { name: true } } } },
      staffIn: { where: { isActive: true }, select: { id: true, salonId: true } },
    },
  });
  if (!user?.isActive) throw new Error("User account is inactive or unavailable.");
  socket.data.identity = {
    userId: user.id,
    roles: user.roles.map(({ role }) => role.name),
    staffMemberships: user.staffIn,
  } satisfies SocketIdentity;
}

function identityFor(socket: Socket): SocketIdentity {
  return socket.data.identity as SocketIdentity;
}

async function authorizeSalonRoom(identity: SocketIdentity, salonId: string, branch: boolean) {
  const salon = await prisma.salon.findUnique({
    where: { id: salonId },
    select: { id: true, ownerId: true, parentId: true, isActive: true, parent: { select: { ownerId: true, isActive: true } } },
  });
  if (!salon || (branch ? !salon.parentId : salon.parentId !== null)) return false;
  if (isAdmin(identity.roles)) return true;
  const rootOwnerId = salon.parent?.ownerId ?? salon.ownerId;
  if (identity.roles.includes("VENDOR") && rootOwnerId === identity.userId) return true;
  if (identity.staffMemberships.some((membership) => membership.salonId === salon.id)) return true;
  return identity.roles.includes("CUSTOMER")
    && salon.isActive
    && (!salon.parent || salon.parent.isActive);
}

async function authorizeStaffRoom(identity: SocketIdentity, staffId: string) {
  const staff = await prisma.salonStaff.findUnique({
    where: { id: staffId },
    select: { id: true, userId: true, isActive: true, salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } } },
  });
  if (!staff) return false;
  if (isAdmin(identity.roles)) return true;
  if (identity.userId === staff.userId && staff.isActive) return true;
  const ownerId = staff.salon.parent?.ownerId ?? staff.salon.ownerId;
  return identity.roles.includes("VENDOR") && ownerId === identity.userId;
}

async function authorizeBookingRoom(identity: SocketIdentity, bookingId: string) {
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      customerId: true,
      staffId: true,
      salon: { select: { ownerId: true, parent: { select: { ownerId: true } } } },
    },
  });
  if (!booking) return false;
  if (isAdmin(identity.roles) || booking.customerId === identity.userId) return true;
  if (booking.staffId && identity.staffMemberships.some(({ id }) => id === booking.staffId)) return true;
  const ownerId = booking.salon.parent?.ownerId ?? booking.salon.ownerId;
  return identity.roles.includes("VENDOR") && ownerId === identity.userId;
}

async function roomsForSubscription(identity: SocketIdentity, payload: z.infer<typeof subscriptionSchema>) {
  const rooms: string[] = [];
  if (payload.global) {
    if (!isSuperAdmin(identity.roles)) throw { status: 403, code: "SLOT_GLOBAL_ROOM_FORBIDDEN", message: "Only a super administrator can subscribe to global slot events." };
    rooms.push("slot:global");
  }
  const checks: Array<{ ids: string[]; room: (id: string) => string; authorize: (id: string) => Promise<boolean>; code: string }> = [
    { ids: payload.salonIds ?? [], room: salonRoom, authorize: (id) => authorizeSalonRoom(identity, id, false), code: "SLOT_SALON_ROOM_FORBIDDEN" },
    { ids: payload.branchIds ?? [], room: branchRoom, authorize: (id) => authorizeSalonRoom(identity, id, true), code: "SLOT_BRANCH_ROOM_FORBIDDEN" },
    { ids: payload.staffIds ?? [], room: staffRoom, authorize: (id) => authorizeStaffRoom(identity, id), code: "SLOT_STAFF_ROOM_FORBIDDEN" },
    { ids: payload.bookingIds ?? [], room: bookingRoom, authorize: (id) => authorizeBookingRoom(identity, id), code: "SLOT_BOOKING_ROOM_FORBIDDEN" },
  ];
  for (const check of checks) {
    for (const id of check.ids) {
      if (!await check.authorize(id)) throw { status: 403, code: check.code, message: "You are not authorized to subscribe to this slot room." };
      rooms.push(check.room(id));
    }
  }
  for (const requested of payload.dateRooms ?? []) {
    if (requested.branchId) {
      const branch = await prisma.salon.findFirst({
        where: { id: requested.branchId, parentId: requested.salonId, isActive: true },
        select: { id: true },
      });
      if (!branch || !await authorizeSalonRoom(identity, requested.branchId, true)) {
        throw { status: 403, code: "SLOT_BRANCH_ROOM_FORBIDDEN", message: "You are not authorized to subscribe to this slot room." };
      }
    } else if (!await authorizeSalonRoom(identity, requested.salonId, false)) {
      throw { status: 403, code: "SLOT_SALON_ROOM_FORBIDDEN", message: "You are not authorized to subscribe to this slot room." };
    }
    rooms.push(availabilityDateRoom(requested.salonId, requested.branchId, requested.date));
  }
  return rooms;
}

function roomsForUnsubscription(payload: z.infer<typeof subscriptionSchema>) {
  return [
    ...(payload.global ? ["slot:global"] : []),
    ...(payload.salonIds ?? []).map(salonRoom),
    ...(payload.branchIds ?? []).map(branchRoom),
    ...(payload.staffIds ?? []).map(staffRoom),
    ...(payload.bookingIds ?? []).map(bookingRoom),
    ...(payload.dateRooms ?? []).map(({ salonId, branchId, date }) => availabilityDateRoom(salonId, branchId, date)),
  ];
}

export function publishSlotAvailabilityUpdated(change: SlotAvailabilityChange) {
  if (!io || !realtimeEnabled) return;
  const payload = {
    salonId: change.salonId,
    branchId: change.branchId ?? null,
    staffId: change.staffId ?? null,
    date: change.date,
    ...(change.startTime ? { startTime: change.startTime } : {}),
    ...(change.endTime ? { endTime: change.endTime } : {}),
    ...(change.status ? { status: change.status } : {}),
    updatedAt: new Date().toISOString(),
  };
  let recipients = io.to(salonRoom(change.salonId));
  if (change.branchId) recipients = recipients.to(branchRoom(change.branchId));
  if (change.staffId) recipients = recipients.to(staffRoom(change.staffId));
  recipients = recipients.to(availabilityDateRoom(change.salonId, change.branchId, change.date));
  recipients.emit("slot:availability:updated", payload);
  recipients.emit("slot:availability", payload);
}

export function publishBookingSlotChanged(change: BookingSlotChange) {
  if (!io || !realtimeEnabled) return;
  const statusEvent = change.status === "PENDING"
    ? "slot:booking:reserved"
    : change.status === "CONFIRMED"
    ? "slot:booking:confirmed"
    : change.status === "CHECKED_IN"
      ? "slot:booking:checked_in"
    : change.status === "IN_PROGRESS"
      ? "slot:booking:in_progress"
      : change.status === "DONE"
        ? "slot:booking:completed"
        : "slot:booking:cancelled";
  const date = change.date;
  const publicPayload = {
    salonId: change.salonId,
    branchId: change.branchId ?? null,
    staffId: change.staffId,
    date,
    startAt: change.startAt.toISOString(),
    endAt: change.endAt.toISOString(),
    bookingStatus: change.status,
  };
  publishSlotAvailabilityUpdated({
    salonId: change.salonId,
    branchId: change.branchId,
    staffId: change.staffId,
    date,
    startTime: change.startTime,
    endTime: change.endTime,
    status: change.status,
  });
  let salonRecipients = io.to(salonRoom(change.salonId));
  if (change.branchId) salonRecipients = salonRecipients.to(branchRoom(change.branchId));
  salonRecipients.emit(statusEvent, publicPayload);
  const publicStatusEvent = change.status === "PENDING"
    ? ["slot:reserved", "slot:booked"]
    : change.status === "CONFIRMED"
      ? ["slot:confirmed"]
      : change.status === "CHECKED_IN"
        ? ["slot:checked-in"]
      : change.status === "IN_PROGRESS"
        ? ["slot:in-progress"]
        : change.status === "DONE"
          ? ["slot:completed", "slot:released"]
          : ["slot:cancelled", "slot:released"];
  const staffRecipients = io.to(staffRoom(change.staffId)).to(bookingRoom(change.bookingId));
  const privatePayload = {
    ...publicPayload,
    bookingId: change.bookingId,
  };
  staffRecipients.emit(statusEvent, privatePayload);
  for (const event of publicStatusEvent) salonRecipients.emit(event, publicPayload);
  for (const event of publicStatusEvent) staffRecipients.emit(event, privatePayload);
}

export function publishStaffStatusChanged(input: {
  salonId: string;
  branchId?: string | null;
  staffId: string;
  isActive: boolean;
  availabilityStatus?: string;
  accountStatusChanged?: boolean;
}) {
  if (!io || !realtimeEnabled) return;
  const payload = {
    salonId: input.salonId,
    branchId: input.branchId ?? null,
    staffId: input.staffId,
    isActive: input.isActive,
    ...(input.availabilityStatus ? { availabilityStatus: input.availabilityStatus } : {}),
    updatedAt: new Date().toISOString(),
  };
  let recipients = io.to(salonRoom(input.salonId));
  if (input.branchId) recipients = recipients.to(branchRoom(input.branchId));
  recipients = recipients.to(staffRoom(input.staffId));
  recipients.emit("slot:staff:status:updated", payload);
  if (input.accountStatusChanged) {
    recipients.emit(input.isActive ? "slot:staff:activated" : "slot:staff:deactivated", payload);
  }
}

export function publishSlotConfigurationUpdated(input: { salonId?: string; branchId?: string; configVersion: number }) {
  if (!io || !realtimeEnabled) return;
  const payload = {
    ...(input.salonId ? { salonId: input.salonId } : {}),
    ...(input.branchId ? { branchId: input.branchId } : {}),
    configVersion: input.configVersion,
    updatedAt: new Date().toISOString(),
  };
  if (input.salonId) {
    let recipients = io.to(salonRoom(input.salonId));
    if (input.branchId) recipients = recipients.to(branchRoom(input.branchId));
    recipients.emit("slot:configuration:updated", payload);
  } else {
    io.to("slot:global").emit("slot:configuration:updated", payload);
  }
}

export function publishNotificationNew(userId: string, notification: Record<string, unknown>) {
  if (!io || !realtimeEnabled) return;
  io.to(`user:${userId}`).emit("notification:new", notification);
}

export function publishPaymentUpdated(input: {
  paymentId: string;
  bookingId?: string | null;
  invoiceId?: string | null;
  status: string;
}) {
  if (!io || !realtimeEnabled) return;
  const payload = { ...input, updatedAt: new Date().toISOString() };
  if (input.bookingId) io.to(`booking:${input.bookingId}`).emit("booking:payment:updated", payload);
  if (input.invoiceId) io.to(`invoice:${input.invoiceId}`).emit("invoice:payment:updated", payload);
  if (input.invoiceId || input.bookingId) {
    // Salon rooms are supplied by callers after resolving the tenant; this event
    // remains available for direct booking and invoice room subscribers.
  }
}

export function initializeSlotRealtime(httpServer: HttpServer, dependencies: SlotRealtimeDependencies) {
  if (io) throw new Error("Slot realtime server is already initialized.");
  const origins = env.CORS_ORIGIN?.split(",").map((origin) => origin.trim()).filter(Boolean);
  io = new Server(httpServer, {
    cors: { origin: origins?.length ? origins : "*" },
  });
  io.use((socket, next) => {
    if (!realtimeEnabled) {
      next(new Error("REALTIME_DISABLED"));
      return;
    }
    void authenticateSocket(socket).then(() => next()).catch((error: unknown) => {
      logger.warn("slot_socket_authentication_failed", { message: error instanceof Error ? error.message : "Authentication failed." });
      next(new Error("UNAUTHORIZED"));
    });
  });
  io.on("connection", (socket) => {
    const identity = socket.data.identity as SocketIdentity | undefined;
    if (identity?.userId) {
      void socket.join(`user:${identity.userId}`);
    }
    socket.on("slot:subscribe", (input: unknown, ack?: unknown) => {
      void (async () => {
        try {
          const payload = subscriptionSchema.parse(input);
          const rooms = await roomsForSubscription(identityFor(socket), payload);
          await socket.join(rooms);
          acknowledge(socket, ack, { success: true, rooms });
        } catch (error) {
          if (error instanceof z.ZodError) {
            acknowledge(socket, ack, { success: false, code: "INVALID_SLOT_SUBSCRIPTION", message: "One or more slot room IDs are invalid." });
            return;
          }
          logger.warn("slot_socket_subscription_rejected", { userId: identityFor(socket).userId, message: error instanceof Error ? error.message : String(error) });
          acknowledge(socket, ack, asSocketError(error, "SLOT_SUBSCRIPTION_FAILED"));
        }
      })();
    });

    socket.on("slot:unsubscribe", (input: unknown, ack?: unknown) => {
      void (async () => {
        try {
          const payload = subscriptionSchema.parse(input);
          const rooms = roomsForUnsubscription(payload);
          await Promise.all(rooms.map((room) => socket.leave(room)));
          acknowledge(socket, ack, { success: true, rooms });
        } catch (error) {
          if (error instanceof z.ZodError) {
            acknowledge(socket, ack, { success: false, code: "INVALID_SLOT_SUBSCRIPTION", message: "One or more slot room IDs are invalid." });
            return;
          }
          logger.warn("slot_socket_unsubscription_failed", { userId: identityFor(socket).userId, message: error instanceof Error ? error.message : String(error) });
          acknowledge(socket, ack, asSocketError(error, "SLOT_UNSUBSCRIPTION_FAILED"));
        }
      })();
    });

    const requestAvailability = (input: unknown, ack?: unknown) => {
      void (async () => {
        try {
          const payload = availabilityRequestSchema.parse(input);
          const data = await dependencies.getAvailabilitySnapshot(payload);
          acknowledge(socket, ack, { success: true, data });
        } catch (error) {
          if (error instanceof z.ZodError) {
            acknowledge(socket, ack, { success: false, code: "INVALID_AVAILABILITY_REQUEST", message: "A valid date, service selection, and booking link are required." });
            return;
          }
          logger.warn("slot_socket_availability_request_failed", { userId: identityFor(socket).userId, message: error instanceof Error ? error.message : String(error) });
          acknowledge(socket, ack, asSocketError(error, "AVAILABILITY_REQUEST_FAILED"));
        }
      })();
    };
    socket.on("slot:availability:request", requestAvailability);
    socket.on("slot:request-availability", requestAvailability);

    socket.on("slot:staff:availability:update", (input: unknown, ack?: unknown) => {
      void (async () => {
        try {
          const payload = staffAvailabilityUpdateSchema.parse(input);
          const identity = identityFor(socket);
          const result = await dependencies.updateStaffAvailability(
            { userId: identity.userId, roles: identity.roles },
            payload,
          );
          acknowledge(socket, ack, { success: true, data: result });
        } catch (error) {
          if (error instanceof z.ZodError) {
            acknowledge(socket, ack, { success: false, code: "INVALID_STAFF_AVAILABILITY_UPDATE", message: "A valid slot ID and BUSY or AVAILABLE status are required." });
            return;
          }
          logger.warn("slot_socket_staff_availability_update_failed", { userId: identityFor(socket).userId, message: error instanceof Error ? error.message : String(error) });
          acknowledge(socket, ack, asSocketError(error, "STAFF_AVAILABILITY_UPDATE_FAILED"));
        }
      })();
    });
  });
  return io;
}

export function setSlotRealtimeEnabled(enabled: boolean) {
  const wasEnabled = realtimeEnabled;
  realtimeEnabled = env.SLOT_REALTIME_ENABLED && enabled;
  if (wasEnabled && !realtimeEnabled) io?.disconnectSockets(true);
}

export async function closeSlotRealtime() {
  const instance = io;
  if (!instance) return;
  io = undefined;
  await new Promise<void>((resolve) => instance.close(() => resolve()));
}
