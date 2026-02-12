import { prMonitorWorker } from "./prMonitor";
import { startPrMonitorScheduler } from "./prMonitorScheduler";

import { createLogger } from "~/lib/logger";

const logger = createLogger("workers");

logger.info("Fab workers starting...");
logger.info(`Process started at ${new Date().toISOString()}`);

// Initialize PR monitor worker and scheduler
const stopScheduler = startPrMonitorScheduler();

// Heartbeat for monitoring
const heartbeat = setInterval(
  () => {
    logger.info("Fab workers heartbeat");
  },
  5 * 60 * 1000,
);

async function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down workers");

  clearInterval(heartbeat);
  stopScheduler();

  // Close workers gracefully
  await prMonitorWorker.close();

  process.exit(0);
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

logger.info("Fab workers ready - PR monitoring active");
