import "dotenv/config";
import app from "./src/app.js";
import { initSnapshotCron } from "./src/cron/snapshot.cron.js";
import { initAlertsCron } from "./src/cron/alerts.cron.js";

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`✅ Server running on port ${PORT}`);
  if (process.env.NODE_ENV !== "test") {
    initSnapshotCron();
    initAlertsCron();
  }
});
