import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { getGitHubClientForUser, GitHubAuthError } from "@/lib/github/client";
import { syncPublicForks } from "@/lib/github/open-source-sync";
import { safeJson } from "@/lib/api/json";
import { checkRateLimit } from "@/lib/rate-limit";

function safeSyncError(error: unknown): { status: number; message: string; upstream: boolean } {
  const detail = error as { status?: number; message?: string; response?: { data?: { message?: string } } };
  const upstream = typeof detail?.status === "number";
  const rawMessage = upstream
    ? detail?.response?.data?.message || detail?.message || "GitHub repository synchronization failed."
    : "Repository synchronization failed because of an internal server error.";
  const message = rawMessage.replace(/(token|authorization|secret|password)(\s*[:=]\s*)\S+/gi, "$1$2[redacted]");
  const upstreamStatus = detail.status ?? 500;
  return {
    status: upstream && upstreamStatus === 403 && /rate limit/i.test(message)
      ? 429
      : upstream && upstreamStatus >= 400 && upstreamStatus < 500
        ? upstreamStatus
        : upstream ? 502 : 500,
    message: message.slice(0, 300),
    upstream,
  };
}

function logSyncError(error: unknown) {
  const detail = error instanceof Error ? error : new Error("Unknown synchronization error");
  const safeStack = (detail.stack ?? "").replace(/(token|authorization|secret|password)(\s*[:=]\s*)\S+/gi, "$1$2[redacted]");
  console.error("Open Source GitHub sync failed", { message: detail.message, stack: safeStack });
}

export async function GET() {
  try {
    const session = await requireSession();
    const [repositories, account] = await Promise.all([
      db.orm.public.Repository.where({ userId: session.userId }).all(),
      db.orm.public.GitHubAccount.where({ userId: session.userId, isConnected: true }).first(),
    ]);
    const publicForks = repositories
      .filter((repo) => repo.isOwned && repo.isFork && !repo.isPrivate)
      .sort((a, b) => a.fullName.localeCompare(b.fullName));

    return safeJson({
      authenticated: true,
      githubConnected: Boolean(account),
      totalPublicForks: publicForks.length,
      repositories: publicForks,
    });
  } catch (error) {
    if (error instanceof UnauthorizedError) return NextResponse.json({ error: error.message }, { status: 401 });
    console.error("Open Source repositories load failed", error instanceof Error ? error.message : "Unknown database error");
    return NextResponse.json({ error: "Open Source repositories could not be loaded. Retry in a moment." }, { status: 500 });
  }
}

export async function POST() {
  try {
    const session = await requireSession();
    const rateLimit = checkRateLimit(`open-source-sync:${session.userId}`, 10, 60_000);
    if (!rateLimit.allowed) {
      return NextResponse.json({ error: "Repository refresh is temporarily rate limited. Try again shortly." }, { status: 429 });
    }
    const client = await getGitHubClientForUser(session.userId);
    const summary = await syncPublicForks(client);
    const repositories = await db.orm.public.Repository.where({ userId: session.userId }).all();
    const publicForks = repositories.filter((repo) => repo.isOwned && repo.isFork && !repo.isPrivate);
    return safeJson({
      summary,
      totalPublicForks: publicForks.length,
      repositories: publicForks,
    }, { status: summary.errors.length ? 207 : 200 });
  } catch (error) {
    if (error instanceof UnauthorizedError || error instanceof GitHubAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    const upstream = safeSyncError(error);
    logSyncError(error);
    return NextResponse.json({
      error: upstream.upstream
        ? `GitHub repository sync failed (HTTP ${upstream.status}): ${upstream.message}`
        : upstream.message,
    }, { status: upstream.status });
  }
}
