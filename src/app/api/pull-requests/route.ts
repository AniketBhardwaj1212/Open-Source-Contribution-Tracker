import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { safeJson } from "@/lib/api/json";

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const url = new URL(request.url);
    const state = url.searchParams.get("state");
    const reviewStatus = url.searchParams.get("reviewStatus");
    const ciStatus = url.searchParams.get("ciStatus");
    const search = url.searchParams.get("search")?.toLowerCase().trim();

    const [prs, repos] = await Promise.all([
      db.orm.public.PullRequest.where({ userId: session.userId }).all(),
      db.orm.public.Repository.where({ userId: session.userId }).all(),
    ]);

    const repoMap = new Map(repos.map((r) => [r.id, r]));
    const now = Date.now();

    let enriched = prs.map((pr) => {
      const lastActivity = pr.lastActivityAt || pr.updatedAt;
      const daysInactive = Math.floor(
        (now - new Date(lastActivity).getTime()) / (1000 * 60 * 60 * 24)
      );
      return {
        ...pr,
        daysInactive,
        isInactive: pr.state === "open" && daysInactive >= 5,
        repository: repoMap.get(pr.repositoryId) ?? null,
      };
    });

    if (state && state !== "ALL") {
      enriched = enriched.filter((p) => p.state === state);
    }
    if (reviewStatus && reviewStatus !== "ALL") {
      enriched = enriched.filter((p) => p.reviewStatus === reviewStatus);
    }
    if (ciStatus && ciStatus !== "ALL") {
      enriched = enriched.filter((p) => p.ciStatus === ciStatus);
    }
    if (search) {
      enriched = enriched.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          String(p.number).includes(search) ||
          (p.repository?.fullName || "").toLowerCase().includes(search)
      );
    }

    enriched.sort(
      (a, b) =>
        new Date(b.lastActivityAt || b.updatedAt).getTime() -
        new Date(a.lastActivityAt || a.updatedAt).getTime()
    );

    return safeJson({ pullRequests: enriched });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load pull requests" }, { status: 500 });
  }
}
