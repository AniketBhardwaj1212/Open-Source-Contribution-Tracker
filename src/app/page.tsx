"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  FolderGit2,
  CircleDot,
  Clock,
  GitPullRequest,
  Eye,
  AlertTriangle,
  GitMerge,
  CalendarClock,
  Sparkles,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import { Card, StatusBadge, EmptyState, SkeletonCard, GitHubIcon } from "@/components/ui";

interface DashboardPayload {
  authenticated: boolean;
  sync?: { status: string; error: string | null; finishedAt: string | null };
  overview: {
    totalRepositories: number;
    assignedIssues: number;
    openIssues: number;
    issuesInProgress: number;
    openPullRequests: number;
    prsAwaitingReview: number;
    prsRequiringChanges: number;
    mergedPullRequests: number;
    overdueTasks: number;
  };
  sections: {
    activeContributions: Array<{
      id: string;
      title: string;
      personalStatus: string;
      priority: string;
      progressPercent: number;
      repository?: { fullName: string } | null;
    }>;
    issuesRequiringAttention: Array<{
      id: string;
      number: number;
      title: string;
      url: string;
      personalStatus: string;
      repository?: { fullName: string } | null;
    }>;
    prsAwaitingReview: Array<{
      id: string;
      number: number;
      title: string;
      url: string;
      ciStatus: string;
      repository?: { fullName: string } | null;
    }>;
    prsWithChangesRequested: Array<{
      id: string;
      number: number;
      title: string;
      url: string;
      repository?: { fullName: string } | null;
    }>;
    recentlyCompleted: Array<{
      id: string;
      number: number;
      title: string;
      url: string;
      repository?: { fullName: string } | null;
    }>;
    upcomingDeadlines: Array<{
      id: string;
      title: string;
      deadline: string;
      priority: string;
    }>;
    recentActivity: Array<{
      id: string;
      title: string;
      description?: string | null;
      occurredAt: string;
      source: string;
    }>;
    aiRecommendations: Array<{
      title: string;
      reason: string;
      priority: string;
      linkUrl?: string;
    }>;
  };
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");

  const loadDashboard = () => {
    fetch("/api/dashboard")
      .then(async (r) => {
        const payload = await r.json();
        if (!r.ok) throw new Error(payload.error || "Dashboard data could not be loaded.");
        setData(payload);
        setLoadError(null);
      })
      .catch((error: unknown) => setLoadError(error instanceof Error ? error.message : "Dashboard data could not be loaded."))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadDashboard();
    const onSync = () => loadDashboard();
    const onSearch = (e: Event) => {
      setSearchTerm(((e as CustomEvent<string>).detail || "").toLowerCase());
    };
    window.addEventListener("contribflow:synced", onSync);
    window.addEventListener("contribflow:search", onSearch);
    return () => {
      window.removeEventListener("contribflow:synced", onSync);
      window.removeEventListener("contribflow:search", onSearch);
    };
  }, []);

  useEffect(() => {
    if (data?.sync?.status !== "RUNNING") return;
    const timer = window.setInterval(loadDashboard, 5000);
    return () => window.clearInterval(timer);
  }, [data?.sync?.status]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <SkeletonCard key={i} />
          ))}
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <Card className="border-rose-500/30 bg-rose-500/5">
        <h1 className="text-sm font-semibold text-white">Dashboard data unavailable</h1>
        <p className="mt-2 text-xs text-rose-200">{loadError}</p>
        <button onClick={() => { setLoading(true); loadDashboard(); }} className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:bg-white/5">
          Retry
        </button>
      </Card>
    );
  }

  const ov = data?.overview;
  const sec = data?.sections;

  const statCards = [
    { label: "Total Repositories", value: ov?.totalRepositories ?? 0, icon: FolderGit2, color: "text-indigo-400" },
    { label: "Assigned Issues", value: ov?.assignedIssues ?? 0, icon: CircleDot, color: "text-blue-400" },
    { label: "Open Issues", value: ov?.openIssues ?? 0, icon: CircleDot, color: "text-cyan-400" },
    { label: "Issues In Progress", value: ov?.issuesInProgress ?? 0, icon: Clock, color: "text-violet-400" },
    { label: "Open Pull Requests", value: ov?.openPullRequests ?? 0, icon: GitPullRequest, color: "text-emerald-400" },
    { label: "PRs Awaiting Review", value: ov?.prsAwaitingReview ?? 0, icon: Eye, color: "text-amber-400" },
    { label: "PRs Requiring Changes", value: ov?.prsRequiringChanges ?? 0, icon: AlertTriangle, color: "text-rose-400" },
    { label: "Merged PRs", value: ov?.mergedPullRequests ?? 0, icon: GitMerge, color: "text-purple-400" },
    { label: "Overdue Tasks", value: ov?.overdueTasks ?? 0, icon: CalendarClock, color: "text-rose-400" },
  ];

  const filterMatch = (text: string) =>
    !searchTerm || text.toLowerCase().includes(searchTerm);

  return (
    <div className="space-y-6">
      {data?.sync?.status === "RUNNING" && (
        <Card className="border-blue-500/20 bg-blue-500/5">
          <p className="text-xs text-blue-100">GitHub synchronization is running in the background. Saved statistics remain available and will update as resources finish.</p>
        </Card>
      )}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Contribution Command Center
          </h1>
          <p className="text-xs text-zinc-400">
            Real-time overview of your repositories, assigned issues, pull requests, and deadlines.
          </p>
        </div>
        {!data?.authenticated && (
          <a
            href="/api/auth/github"
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-indigo-500"
          >
            <GitHubIcon className="h-4 w-4" />
            <span>Connect GitHub Account</span>
          </a>
        )}
      </div>

      {!data?.authenticated && (
        <Card className="border-indigo-500/30 bg-gradient-to-r from-indigo-500/10 via-violet-500/5 to-transparent">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Connect GitHub once to automate your open-source workflow
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                ContribFlow will sync your owned, starred, and contributed repositories, assigned issues, PR review statuses, and CI checks automatically.
              </p>
            </div>
            <Link
              href="/settings"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              <span>Setup Guide</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </Card>
      )}

      {data?.sync?.status === "PARTIAL_FAILURE" || data?.sync?.status === "FAILED" ? (
        <Card className="border-amber-500/30 bg-amber-500/5">
          <h2 className="text-sm font-semibold text-amber-100">GitHub sync {data.sync.status === "FAILED" ? "failed" : "was incomplete"}</h2>
          <p className="mt-1 text-xs text-amber-200/80">{data.sync.error || "Some GitHub data may be missing. Retry synchronization from Settings."}</p>
        </Card>
      ) : data?.sync?.status === "NEVER_RUN" ? (
        <Card className="border-blue-500/30 bg-blue-500/5">
          <p className="text-xs text-blue-100">GitHub has not been synchronized yet. Current counts reflect saved workspace data.</p>
        </Card>
      ) : null}

      {/* Overview Cards */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {statCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: idx * 0.02 }}
            >
              <Card className="flex items-center justify-between p-4">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    {card.label}
                  </p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold text-white">
                    {card.value}
                  </p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/[0.04]">
                  <Icon className={`h-5 w-5 ${card.color}`} />
                </div>
              </Card>
            </motion.div>
          );
        })}
      </div>

      {/* Main Dashboard Sections */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* 1. My Active Contributions */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">My Active Contributions</h2>
            <Link href="/contributions" className="text-xs text-indigo-400 hover:underline">
              Open workspace
            </Link>
          </div>
          {sec?.activeContributions?.length ? (
            <div className="space-y-2.5">
              {sec.activeContributions
                .filter((c) => filterMatch(c.title))
                .map((c) => (
                  <div
                    key={c.id}
                    className="rounded-lg border border-white/[0.06] bg-zinc-900/50 p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-zinc-100">
                        {c.title}
                      </span>
                      <StatusBadge value={c.personalStatus} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400">
                      <span>{c.repository?.fullName}</span>
                      <span className="font-mono">{c.progressPercent}%</span>
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <EmptyState
              icon={CircleDot}
              title="No active contributions yet"
              description="Create a contribution workspace item linked to any GitHub issue."
            />
          )}
        </Card>

        {/* 2. AI Recommendations */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              <h2 className="text-sm font-semibold text-white">AI Recommendations</h2>
            </div>
            <Link href="/ai" className="text-xs text-indigo-400 hover:underline">
              Open AI Assistant
            </Link>
          </div>
          {sec?.aiRecommendations?.length ? (
            <div className="space-y-2.5">
              {sec.aiRecommendations.map((rec, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-white/[0.06] bg-zinc-900/50 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium text-zinc-100">{rec.title}</p>
                    <StatusBadge value={rec.priority} />
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">{rec.reason}</p>
                  {rec.linkUrl && (
                    <a
                      href={rec.linkUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                    >
                      <span>Open on GitHub</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Sparkles}
              title="All caught up"
              description="No urgent blockers, stale issues, or failing PR checks detected."
            />
          )}
        </Card>

        {/* 3. Issues Requiring Attention */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Issues Requiring Attention</h2>
            <Link href="/issues" className="text-xs text-indigo-400 hover:underline">
              View all
            </Link>
          </div>
          {sec?.issuesRequiringAttention?.length ? (
            <div className="space-y-2">
              {sec.issuesRequiringAttention
                .filter((i) => filterMatch(i.title))
                .map((issue) => (
                  <div
                    key={issue.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-zinc-900/50 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-zinc-100">
                        <span className="mr-1.5 font-mono text-zinc-400">
                          #{issue.number}
                        </span>
                        {issue.title}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {issue.repository?.fullName}
                      </p>
                    </div>
                    <StatusBadge value={issue.personalStatus} />
                  </div>
                ))}
            </div>
          ) : (
            <EmptyState
              icon={CircleDot}
              title="No open assigned issues"
              description="Assigned GitHub issues will appear here after syncing."
            />
          )}
        </Card>

        {/* 4. PRs Awaiting Review & Changes Requested */}
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              PRs Awaiting Review &amp; Changes
            </h2>
            <Link href="/pull-requests" className="text-xs text-indigo-400 hover:underline">
              View all
            </Link>
          </div>
          {sec?.prsWithChangesRequested?.length || sec?.prsAwaitingReview?.length ? (
            <div className="space-y-2">
              {sec.prsWithChangesRequested.map((pr) => (
                <a
                  key={pr.id}
                  href={pr.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/20 bg-rose-500/5 px-3 py-2.5 hover:bg-rose-500/10"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-zinc-100">
                      <span className="mr-1.5 font-mono text-rose-300">#{pr.number}</span>
                      {pr.title}
                    </p>
                    <p className="text-[11px] text-zinc-400">{pr.repository?.fullName}</p>
                  </div>
                  <StatusBadge value="CHANGES_REQUESTED" />
                </a>
              ))}
              {sec.prsAwaitingReview.map((pr) => (
                <a
                  key={pr.id}
                  href={pr.url}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.06] bg-zinc-900/50 px-3 py-2.5 hover:bg-zinc-900"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-zinc-100">
                      <span className="mr-1.5 font-mono text-zinc-400">#{pr.number}</span>
                      {pr.title}
                    </p>
                    <p className="text-[11px] text-zinc-500">{pr.repository?.fullName}</p>
                  </div>
                  <StatusBadge value="AWAITING_REVIEW" />
                </a>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={GitPullRequest}
              title="No open pull requests"
              description="Your open PRs awaiting review or needing changes will appear here."
            />
          )}
        </Card>

        {/* 5. Recently Completed & Deadlines */}
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-white">
            Recently Completed &amp; Upcoming Deadlines
          </h2>
          <div className="space-y-3">
            {sec?.upcomingDeadlines?.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs"
              >
                <span className="truncate text-zinc-100">{d.title}</span>
                <span className="font-mono text-[11px] text-amber-300">
                  Due {new Date(d.deadline).toLocaleDateString()}
                </span>
              </div>
            ))}
            {sec?.recentlyCompleted?.map((pr) => (
              <div
                key={pr.id}
                className="flex items-center justify-between rounded-lg border border-white/[0.06] bg-zinc-900/40 px-3 py-2 text-xs"
              >
                <span className="truncate text-zinc-200">
                  #{pr.number} {pr.title}
                </span>
                <StatusBadge value="merged" />
              </div>
            ))}
            {!sec?.upcomingDeadlines?.length && !sec?.recentlyCompleted?.length && (
              <p className="text-xs text-zinc-500">
                No recent merges or upcoming contribution deadlines.
              </p>
            )}
          </div>
        </Card>

        {/* 6. Repository Activity */}
        <Card>
          <h2 className="mb-3 text-sm font-semibold text-white">Repository Activity</h2>
          {sec?.recentActivity?.length ? (
            <div className="space-y-2">
              {sec.recentActivity.map((act) => (
                <div
                  key={act.id}
                  className="flex items-start justify-between gap-3 border-b border-white/[0.05] pb-2 last:border-0"
                >
                  <div>
                    <p className="text-xs font-medium text-zinc-200">{act.title}</p>
                    {act.description && (
                      <p className="text-[11px] text-zinc-500">{act.description}</p>
                    )}
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-zinc-500">
                    {new Date(act.occurredAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">
              Activity logs will populate as GitHub syncs and webhooks arrive.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
