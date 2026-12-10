import { prisma } from "../../infrastructure/database/prisma";
import { bookingService } from "./booking.service";
import { retryPendingSettlements, runAutomaticSettlements } from "./booking-finance.service";
import { refreshGlobalSlotConfiguration } from "../admin/slot-configuration.service";

let running = false;
let lastUnpaidBookingSweep = 0;
const tick = async () => {
  if (running) return;
  running = true;
  try {
    await refreshGlobalSlotConfiguration();
    await runAutomaticSettlements();
    await retryPendingSettlements();
    if (Date.now() - lastUnpaidBookingSweep >= 60_000) {
      lastUnpaidBookingSweep = Date.now();
      await bookingService.cancelExpiredUnpaidOnlineBookings();
      await bookingService.cancelExpiredPendingBookings();
    }
  } catch (error) {
    console.error("booking_settlement_worker_error", error);
  } finally {
    running = false;
  }
};

const timer = setInterval(() => void tick(), 5_000);
void tick();

const shutdown = async () => {
  clearInterval(timer);
  await prisma.$disconnect();
  process.exit(0);
};

process.once("SIGTERM", () => void shutdown());
process.once("SIGINT", () => void shutdown());
