"use client";

import React, { useEffect, useState } from "react";
import { GitPullRequest, ExternalLink, Clock } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface PRItem {
  id: string;
  number: number;
  title: string;
  url: string;
  headBranch: string;
  baseBranch: string;
  state: string;
  reviewStatus: string;
  mergeStatus: string;
  ciStatus: string;
  isDraft: boolean;
  daysInactive: number;
  isInactive: boolean;
  repository?: { fullName: string } | null;
}

export default function PullRequestsPage() {
  const [prs, setPrs] = useState<PRItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [stateFilter, setStateFilter] = useState("ALL");
  const [reviewFilter, setReviewFilter] = useState("ALL");

  useEffect(() => {
    const params = new URLSearchParams();
    if (stateFilter !== "ALL") params.set("state", stateFilter);
    if (reviewFilter !== "ALL") params.set("reviewStatus", reviewFilter);

    fetch(`/api/pull-requests?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setPrs(d.pullRequests || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [stateFilter, reviewFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Pull Requests</h1>
          <p className="text-xs text-zinc-400">
            Monitor review states, CI/CD checks, mergeability, and inactive PRs.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">State: All</option>
            <option value="open">Open</option>
            <option value="merged">Merged</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={reviewFilter}
            onChange={(e) => setReviewFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Review: All</option>
            <option value="AWAITING_REVIEW">Awaiting Review</option>
            <option value="CHANGES_REQUESTED">Changes Requested</option>
            <option value="APPROVED">Approved</option>
          </select>
        </div>
      </div>

      {loading ? (
        <p className="text-xs text-zinc-400">Loading pull requests...</p>
      ) : !prs.length ? (
        <EmptyState
          icon={GitPullRequest}
          title="No pull requests found"
          description="Your authored and involved pull requests will appear here once synced."
        />
      ) : (
        <div className="space-y-3">
          {prs.map((pr) => (
            <Card key={pr.id} className="p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-zinc-400">
                      {pr.repository?.fullName}#{pr.number}
                    </span>
                    <StatusBadge value={pr.state} />
                    <StatusBadge value={pr.reviewStatus} />
                    <StatusBadge value={pr.ciStatus} />
                    {pr.isDraft && <StatusBadge value="DRAFT" />}
                    {pr.isInactive && (
                      <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                        <Clock className="h-3 w-3" />
                        {pr.daysInactive}d idle
                      </span>
                    )}
                  </div>
                  <a
                    href={pr.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-white hover:text-indigo-300"
                  >
                    <span>{pr.title}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
                  </a>
                  <p className="font-mono text-[11px] text-zinc-500">
                    {pr.headBranch} → {pr.baseBranch}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
