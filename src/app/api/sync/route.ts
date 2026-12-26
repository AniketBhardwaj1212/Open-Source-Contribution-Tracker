import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { syncAllForUser } from "@/lib/github/sync";
import { GitHubAuthError } from "@/lib/github/client";
import { enqueueUserSyncJob } from "@/lib/queue/bullmq";
import { checkRateLimit } from "@/lib/rate-limit";

export async function GET() {
  try {
    const session = await requireSession();
    const jobs = await db.orm.public.SyncJob.where({ userId: session.userId }).all();
    jobs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return NextResponse.json({ jobs: jobs.slice(0, 20) });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to fetch sync jobs" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const rl = checkRateLimit(`sync:${session.userId}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    const url = new URL(request.url);
    const background = url.searchParams.get("background") === "true";

    if (background) {
      const jobId = await enqueueUserSyncJob(session.userId);
      if (jobId) {
        return NextResponse.json({ queued: true, mode: "bullmq", jobId, status: "accepted" }, { status: 202 });
      }
    }

    const summary = await syncAllForUser(session.userId);
    return NextResponse.json({ queued: false, mode: "inline", summary });
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof GitHubAuthError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    console.error("GitHub sync failed:", err instanceof Error ? err.name : "Unknown error");
    return NextResponse.json(
      { error: "GitHub synchronization failed. Check your connection and retry." },
      { status: 500 }
    );
  }
}
