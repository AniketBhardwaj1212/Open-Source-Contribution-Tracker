import { Queue } from "bullmq";
import IORedis from "ioredis";
import { getEnv } from "@/lib/env";

let redisConnection: IORedis | null = null;
let syncQueueInstance: Queue | null = null;

function getRedisConnection(): IORedis | null {
  if (redisConnection) return redisConnection;
  try {
    redisConnection = new IORedis(getEnv().REDIS_URL, {
      maxRetriesPerRequest: null,
      lazyConnect: true,
      enableOfflineQueue: false,
    });
    redisConnection.on("error", () => {
      // Handled gracefully when Redis is unavailable in local dev
    });
    return redisConnection;
  } catch {
    return null;
  }
}

export function getSyncQueue(): Queue | null {
  if (syncQueueInstance) return syncQueueInstance;
  const conn = getRedisConnection();
  if (!conn) return null;
  try {
    syncQueueInstance = new Queue("contribflow-sync", {
      connection: conn as unknown as import("bullmq").ConnectionOptions,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: 50,
        removeOnFail: 100,
      },
    });
    return syncQueueInstance;
  } catch {
    return null;
  }
}

/**
 * Enqueues a background sync job if Redis is reachable; returns false if unavailable
 * so callers can run inline sync as a fallback.
 */
export async function enqueueUserSyncJob(userId: string): Promise<string | null> {
  const queue = getSyncQueue();
  if (!queue) return null;
  try {
    const conn = getRedisConnection();
    if (conn && conn.status === "wait") {
      await conn.connect();
    }
    const stableId = `sync-user:${userId}`;
    const existing = await queue.getJob(stableId);
    if (existing) {
      const state = await existing.getState();
      if (["waiting", "active", "delayed", "prioritized"].includes(state)) return existing.id ?? null;
      await existing.remove();
    }
    const job = await queue.add("sync-user", { userId }, { jobId: stableId });
    return job.id ?? null;
  } catch {
    return null;
  }
}
