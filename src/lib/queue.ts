import { Queue, QueueOptions } from "bullmq";
import IORedis from "ioredis";

import { createLogger } from "./logger";

const logger = createLogger("queue");

// Redis connection for BullMQ
// Use FAB_REDIS_URL if available, otherwise fall back to REDIS_HOST/PORT
const redisUrl = process.env.FAB_REDIS_URL;
const connection = redisUrl
  ? new IORedis(redisUrl, { maxRetriesPerRequest: null })
  : new IORedis({
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT || "6379"),
      maxRetriesPerRequest: null,
    });

connection.on("error", (err) => {
  logger.error({ error: err.message }, "Redis connection error");
});

connection.on("connect", () => {
  logger.info("Redis connected");
});

const defaultQueueOptions: QueueOptions = {
  connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: {
      count: 100,
      age: 24 * 3600, // 24 hours
    },
    removeOnFail: {
      count: 500,
      age: 7 * 24 * 3600, // 7 days
    },
  },
};

// Queue for monitoring workspace PRs for CI status and comments
export const prMonitorQueue = new Queue("pr-monitor", defaultQueueOptions);

export { connection };
