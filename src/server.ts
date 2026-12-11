import dotenv from "dotenv";
dotenv.config();

import { createServer } from "node:http";
import { env } from "./config/env";
import app from "./app";
import logger from "./infrastructure/logger/logger";
import { prisma } from "./infrastructure/database/prisma";
import redis from "./infrastructure/redis/redis";
import { expireStaleSessions } from "./modules/tracking/tracking.service";
import { closeSlotRealtime, initializeSlotRealtime } from "./infrastructure/realtime/slot-socket";
import { directBookingService } from "./modules/direct-booking/direct-booking.service";
import { updateStaffSlotService } from "./modules/staff/staff-live.service";
import { refreshGlobalSlotConfiguration, startGlobalSlotConfigurationRefresh } from "./modules/admin/slot-configuration.service";

const PORT = env.PORT || 4000;

const trackingCleanup = setInterval(() => {
    void expireStaleSessions().catch((error) => logger.error("tracking_session_cleanup_failed", { message: error instanceof Error ? error.message : String(error) }));
}, 5 * 60 * 1000);
trackingCleanup.unref();

const paymentReconciliation = env.PAYMENT_RECONCILIATION_ENABLED
    ? setInterval(() => {
        void prisma.$transaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('payment-reconciliation'))`;
            const expiredRequests = await tx.paymentRequest.updateMany({
                where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
                data: { status: "EXPIRED" },
            });
            const stalePayments = await tx.payment.updateMany({
                where: { status: "PENDING", gatewayStatus: { in: ["created", "creating"] }, createdAt: { lt: new Date(Date.now() - 15 * 60_000) } },
                data: { gatewayStatus: "expired" },
            });
            logger.info("payment_reconciliation_summary", { expiredRequests: expiredRequests.count, stalePayments: stalePayments.count });
        }).catch((error) => logger.error("payment_reconciliation_failed", { message: error instanceof Error ? error.message : "Reconciliation failed" }));
    }, 10 * 60 * 1000)
    : null;
paymentReconciliation?.unref();

const server = createServer(app);
initializeSlotRealtime(server, {
    getAvailabilitySnapshot: (request) => directBookingService.getPublicAvailability(request.slug, {
        appointmentDate: request.date,
        serviceIds: request.serviceIds.join(","),
        branchId: request.branchId,
        staffId: request.staffId,
        includeStaffAvailability: true,
    }),
    updateStaffAvailability: (actor, input) => updateStaffSlotService(actor, input.slotId, {
        isEnabled: input.status === "AVAILABLE",
        reason: input.reason,
    }),
});
const slotConfigurationRefresh = startGlobalSlotConfigurationRefresh();

server.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EADDRINUSE") {
        logger.error("server_start_failed", { message: `Port ${PORT} is already in use`, code: error.code });
        console.error(`Server failed to start: port ${PORT} is already in use.`);
    } else {
        logger.error("server_start_failed", { message: error.message, code: error.code });
        console.error(`Server failed to start: ${error.message}`);
    }
    process.exitCode = 1;
});

void refreshGlobalSlotConfiguration().then(() => {
    server.listen(PORT, "0.0.0.0", () => {
        logger.info(`Server listening on 0.0.0.0:${PORT}`);
        logger.info(`Docs available at http://localhost:${PORT}/api-docs`);
        console.log(`Server listening on 0.0.0.0:${PORT}`);
        console.log(`Docs available at http://localhost:${PORT}/api-docs`);
    });
}).catch((error: unknown) => {
    logger.error("slot_configuration_startup_failed", { message: error instanceof Error ? error.message : String(error) });
    process.exitCode = 1;
});

const shutdown = async (signal: string) => {
    logger.info("server_shutdown", { signal });
    clearInterval(slotConfigurationRefresh);
    if (paymentReconciliation) clearInterval(paymentReconciliation);
    await closeSlotRealtime();
    await prisma.$disconnect();
    if (redis.status !== "end") redis.disconnect();
    process.exit(0);
};

process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));