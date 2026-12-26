import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { getSession } from "@/lib/session";
import { computeNextActionRecommendations } from "@/lib/ai/service";
import { safeJson } from "@/lib/api/json";
import { calculateDashboardOverview } from "@/lib/dashboard/stats";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return safeJson({
      authenticated: false,
      overview: {
        totalRepositories: 0,
        assignedIssues: 0,
        openIssues: 0,
        issuesInProgress: 0,
        openPullRequests: 0,
        prsAwaitingReview: 0,
        prsRequiringChanges: 0,
        mergedPullRequests: 0,
        overdueTasks: 0,
      },
      sections: {
        activeContributions: [],
        issuesRequiringAttention: [],
        prsAwaitingReview: [],
        prsWithChangesRequested: [],
        recentlyCompleted: [],
        upcomingDeadlines: [],
        recentActivity: [],
        aiRecommendations: [],
      },
      analytics: {
        languageDistribution: [],
        monthlyTrends: [],
        repoDistribution: [],
      },
    });
  }

  try {
    const [repos, issues, prs, contributions, activities, user, syncJob] = await Promise.all([
      db.orm.public.Repository.where({ userId: session.userId }).all(),
      db.orm.public.Issue.where({ userId: session.userId }).all(),
      db.orm.public.PullRequest.where({ userId: session.userId }).all(),
      db.orm.public.Contribution.where({ userId: session.userId }).all(),
      db.orm.public.ActivityLog.where({ userId: session.userId }).all(),
      db.orm.public.User.where({ id: session.userId }).first(),
      db.orm.public.SyncJob.where({ userId: session.userId }).all().then((jobs) =>
        jobs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0] ?? null
      ),
    ]);

    const repoMap = new Map(repos.map((r) => [r.id, r]));
    const now = Date.now();

    const overview = calculateDashboardOverview(repos, issues, prs, contributions, now);
    console.info("Dashboard issue statistics", {
      assignedIssueCount: overview.assignedIssues,
      openAssignedIssueCount: overview.openIssues,
      inProgressAssignedIssueCount: overview.issuesInProgress,
    });

    const aiRecommendations = computeNextActionRecommendations({
      issues: issues.map((i) => ({
        ...i,
        repoFullName: repoMap.get(i.repositoryId)?.fullName || "unknown/repo",
      })),
      pullRequests: prs.map((p) => ({
        ...p,
        repoFullName: repoMap.get(p.repositoryId)?.fullName || "unknown/repo",
      })),
      inactiveDaysThreshold: user?.inactiveDaysThreshold ?? 5,
    });

    // Language distribution from repositories
    const langCounts = new Map<string, number>();
    for (const r of repos) {
      const lang = r.language || "Other";
      langCounts.set(lang, (langCounts.get(lang) || 0) + 1);
    }
    const languageDistribution = Array.from(langCounts.entries()).map(([name, value]) => ({
      name,
      value,
    }));

    // Repo contribution distribution
    const repoContribCounts = new Map<string, number>();
    for (const pr of prs) {
      const name = repoMap.get(pr.repositoryId)?.name || "unknown";
      repoContribCounts.set(name, (repoContribCounts.get(name) || 0) + 1);
    }
    const repoDistribution = Array.from(repoContribCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .slice(0, 8);

    // Monthly trends (PRs opened vs merged)
    const monthBuckets = new Map<string, { month: string; opened: number; merged: number }>();
    for (const pr of prs) {
      const d = new Date(pr.githubCreatedAt || pr.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const bucket = monthBuckets.get(key) || { month: key, opened: 0, merged: 0 };
      bucket.opened += 1;
      if (pr.state === "merged") bucket.merged += 1;
      monthBuckets.set(key, bucket);
    }
    const monthlyTrends = Array.from(monthBuckets.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );

    activities.sort(
      (a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime()
    );

    return safeJson({
      authenticated: true,
      sync: syncJob ? {
        status: syncJob.status,
        error: syncJob.errorMessage,
        finishedAt: syncJob.finishedAt,
      } : { status: "NEVER_RUN", error: null, finishedAt: null },
      overview,
      sections: {
        activeContributions: contributions
          .filter((c) => c.personalStatus !== "COMPLETED" && c.personalStatus !== "CANCELLED")
          .slice(0, 6)
          .map((c) => ({ ...c, repository: repoMap.get(c.repositoryId) ?? null })),
        issuesRequiringAttention: issues
          .filter((i) => i.state === "open")
          .slice(0, 6)
          .map((i) => ({ ...i, repository: repoMap.get(i.repositoryId) ?? null })),
        prsAwaitingReview: prs
          .filter((p) => p.state === "open" && p.reviewStatus === "AWAITING_REVIEW")
          .slice(0, 6)
          .map((p) => ({ ...p, repository: repoMap.get(p.repositoryId) ?? null })),
        prsWithChangesRequested: prs
          .filter((p) => p.state === "open" && p.reviewStatus === "CHANGES_REQUESTED")
          .slice(0, 6)
          .map((p) => ({ ...p, repository: repoMap.get(p.repositoryId) ?? null })),
        recentlyCompleted: prs
          .filter((p) => p.state === "merged")
          .slice(0, 6)
          .map((p) => ({ ...p, repository: repoMap.get(p.repositoryId) ?? null })),
        upcomingDeadlines: contributions
          .filter((c) => c.deadline && c.personalStatus !== "COMPLETED")
          .sort(
            (a, b) =>
              new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime()
          )
          .slice(0, 5)
          .map((c) => ({ ...c, repository: repoMap.get(c.repositoryId) ?? null })),
        recentActivity: activities.slice(0, 10),
        aiRecommendations,
      },
      analytics: {
        languageDistribution,
        monthlyTrends,
        repoDistribution,
      },
    });
  } catch (err) {
    console.error("Dashboard load failed:", err instanceof Error ? err.message : "Unknown database error");
    return NextResponse.json({ error: "Dashboard data could not be loaded. Check database connectivity and retry." }, { status: 500 });
  }
}
