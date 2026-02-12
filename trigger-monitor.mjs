import { Queue } from "bullmq";
import IORedis from "ioredis";

const connection = new IORedis("redis://localhost:6379", { 
  maxRetriesPerRequest: null 
});

const prMonitorQueue = new Queue("pr-monitor", { connection });

const workspaceId = '6c933c30-927a-4dd3-9d81-da818db2bfb3';

await prMonitorQueue.add(
  `monitor-${workspaceId}`,
  { workspaceId },
  {
    jobId: `pr-monitor-${workspaceId}`,
    removeOnComplete: true,
    removeOnFail: false,
  }
);

console.log('Job enqueued successfully for workspace:', workspaceId);
await connection.quit();
process.exit(0);
