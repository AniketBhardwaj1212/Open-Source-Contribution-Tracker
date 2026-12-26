import "dotenv/config";
import { Worker, Queue } from "bullmq";
import IORedis from "ioredis";
import { db } from "../prisma/db";
import { syncAllForUser } from "../lib/github/sync";
import { createNotificationSafe } from "../lib/notifications/service";

const redisUrl = process.env.REDIS_URL || "redis://localhost:6379";

async function detectStaleContributions() {
  const users = await db.orm.public.User.all();
  const now = Date.now();

  for (const user of users) {
    const thresholdDays = user.inactiveDaysThreshold || 5;
    const thresholdMs = thresholdDays * 24 * 60 * 60 * 1000;

    const issues = await db.orm.public.Issue.where({
      userId: user.id,
      state: "open",
    }).all();

    for (const issue of issues) {
      const last = issue.lastActivityAt || issue.updatedAt;
      if (now - new Date(last).getTime() >= thresholdMs) {
        await createNotificationSafe({
          userId: user.id,
          type: "CONTRIBUTION_INACTIVE",
          title: `Stale issue #${issue.number}`,
          message: `Issue "${issue.title}" has had no activity for ${thresholdDays}+ days.`,
          linkUrl: issue.url,
          entityType: "Issue",
          entityId: issue.id,
          dedupeKey: `stale-issue-${issue.id}-${new Date().toISOString().slice(0, 10)}`,
        });
      }
    }
  }
}

async function startWorker() {
  const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue("contribflow-sync", {
    connection: connection as unknown as import("bullmq").ConnectionOptions,
  });

  // Schedule periodic reconciliation every 15 minutes
  await queue.upsertJobScheduler(
    "reconcile-all-users-cron",
    { pattern: "*/15 * * * *" },
    { name: "reconcile-all-users", data: {} }
  );

  // Schedule stale detector every 6 hours
  await queue.upsertJobScheduler(
    "detect-stale-cron",
    { pattern: "0 */6 * * *" },
    { name: "detect-stale", data: {} }
  );

  const worker = new Worker(
    "contribflow-sync",
    async (job) => {
      if (job.name === "sync-user" && job.data?.userId) {
        console.log(`[worker] Syncing user ${job.data.userId}`);
        return syncAllForUser(job.data.userId);
      }

      if (job.name === "reconcile-all-users") {
        const accounts = await db.orm.public.GitHubAccount.where({
          isConnected: true,
        }).all();
        for (const acc of accounts) {
          try {
            await syncAllForUser(acc.userId);
          } catch (err) {
            console.error(`[worker] Reconciliation failed for ${acc.userId}:`, err);
          }
        }
        return { usersProcessed: accounts.length };
      }

      if (job.name === "detect-stale") {
        await detectStaleContributions();
        return { checked: true };
      }
    },
    {
      connection: connection as unknown as import("bullmq").ConnectionOptions,
      concurrency: 3,
    }
  );

  worker.on("completed", (job) => {
    console.log(`[worker] Job ${job.name} (${job.id}) completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(`[worker] Job ${job?.name} (${job?.id}) failed:`, err);
  });

  console.log("[worker] ContribFlow background worker started");
}

startWorker().catch((err) => {
  console.error("[worker] Fatal error:", err);
  process.exit(1);
});
