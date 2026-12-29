import express from "express";
import cors from "cors";
import morgan from "morgan";

import authRoutes from "./routes/auth.route.js";
import userRoutes from "./routes/user.route.js";
import roleRoutes from "./routes/role.route.js";
import masterRoutes from "./routes/master.route.js";
import leadRoutes from "./routes/lead.route.js";
import meetingRoutes from "./routes/meeting.route.js";
import taskRoutes from "./routes/tasks.route.js";
import proposalRoutes from "./routes/proposal.route.js";
import dashboardRoutes from "./routes/dashboard.route.js";
import reportRoutes from "./routes/reports.route.js";
import leaderboardRoutes from "./routes/leaderboard.route.js";
import notificationRoutes from "./routes/notification.route.js";
import searchRoutes from "./routes/search.route.js";
import meRoutes from "./routes/me.route.js";
import qcRoutes from "./routes/qc.route.js";
import { addSalon } from "./controllers/founder-quick-actions.controller.js";
import authMiddleware from "./middlewares/authMiddleware.js";

// Founder Command Center Router
import founderRouter from "./routes/founder/index.js";

// Legacy direct routes for founder (preserved for backwards-compatibility)
import founderSalesRoutes from "./routes/founder-sales.route.js";
import founderAcquisitionRoutes from "./routes/founder-acquisition.route.js";

// Error middleware
import errorHandler from "./middlewares/error.middleware.js";

const app = express();

app.use(express.json());
app.use(cors());
if (process.env.NODE_ENV !== "test") {
  app.use(morgan("dev"));
}

// 1. Detect if the client aborted / closed the connection early
app.use((req, res, next) => {
  const startTime = Date.now();

  res.on("close", () => {
    if (!res.writableEnded) {
      const elapsed = Date.now() - startTime;
      console.warn(
        `⚠️ [CLIENT_ABORTED] ${req.method} ${req.originalUrl} was closed by client after ${elapsed}ms (Response was never sent)`
      );
    }
  });

  next();
});

// 2. Alert if a request is taking too long (e.g., > 10 seconds)
app.use((req, res, next) => {
  const timeoutMs = 10000;
  const timer = setTimeout(() => {
    if (!res.writableEnded) {
      console.error(
        `🚨 [SLOW_QUERY_ALERT] ${req.method} ${req.originalUrl} has been hanging for ${timeoutMs / 1000}s! Check database connection or locks.`
      );
    }
  }, timeoutMs);

  res.on("finish", () => clearTimeout(timer));
  res.on("close", () => clearTimeout(timer));

  next();
});

app.get("/", (req, res) => {
  res.send("ZippSalon API is running");
});

// Standard CRM Routes
app.use("/api/auth", authRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/me", meRoutes);
app.use("/api/v1/me", meRoutes);
app.use("/me", meRoutes);
app.use("/api/user", userRoutes);
app.use("/api/roles", roleRoutes);
app.use("/api/masters", masterRoutes);
app.use("/api/leads", leadRoutes);
app.use("/api/qc", qcRoutes);
app.use("/api/meetings", meetingRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/proposals", proposalRoutes);
app.use("/api/dashboard", dashboardRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/leaderboard", leaderboardRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/v1/notifications", notificationRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/v1/search", searchRoutes);
app.post("/api/v1/salons", authMiddleware, addSalon);
app.post("/api/salons", authMiddleware, addSalon);

// Founder Command Center Router (Base URL: /api/v1/founder and /founder alias)
app.use("/api/v1/founder", founderRouter);
app.use("/founder", founderRouter);

// // Preserved founder subroutes for CRM spec compatibility
// app.use("/api/founder/sales", founderSalesRoutes);
// app.use("/api/founder/acquisition", founderAcquisitionRoutes);

app.use(errorHandler);

export default app;
