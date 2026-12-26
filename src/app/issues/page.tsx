"use client";

import React, { useEffect, useState } from "react";
import { CircleDot, ExternalLink, Sparkles, Plus } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface IssueItem {
  id: string;
  number: number;
  title: string;
  body?: string | null;
  url: string;
  state: string;
  personalStatus: string;
  labelsJson: string;
  commentsCount: number;
  repositoryId: string;
  repository?: { fullName: string } | null;
  lastActivityAt?: string | null;
}

const PERSONAL_STATUSES = [
  "BACKLOG",
  "ASSIGNED",
  "IN_PROGRESS",
  "BLOCKED",
  "READY_FOR_REVIEW",
  "COMPLETED",
  "CANCELLED",
];

export default function IssuesPage() {
  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [stateFilter, setStateFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [analysis, setAnalysis] = useState<{
    issueTitle: string;
    data: Record<string, unknown>;
  } | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams();
    if (stateFilter !== "ALL") params.set("state", stateFilter);
    if (statusFilter !== "ALL") params.set("personalStatus", statusFilter);

    fetch(`/api/issues?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setIssues(d.issues || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [stateFilter, statusFilter]);

  async function updatePersonalStatus(id: string, personalStatus: string) {
    await fetch("/api/issues", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, personalStatus }),
    });
    setIssues((prev) =>
      prev.map((i) => (i.id === id ? { ...i, personalStatus } : i))
    );
  }

  async function runIssueAnalysis(issue: IssueItem) {
    setAnalyzingId(issue.id);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "analyze_issue", issueId: issue.id }),
      });
      const data = await res.json();
      if (data.analysis) {
        setAnalysis({ issueTitle: `#${issue.number} ${issue.title}`, data: data.analysis });
      }
    } finally {
      setAnalyzingId(null);
    }
  }

  async function createContributionFromIssue(issue: IssueItem) {
    await fetch("/api/contributions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        repositoryId: issue.repositoryId,
        issueId: issue.id,
        title: `#${issue.number} — ${issue.title}`,
        personalStatus: issue.personalStatus,
      }),
    });
    alert("Contribution workspace created with default checklist!");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">My Issues</h1>
          <p className="text-xs text-zinc-400">
            Track assigned GitHub issues with independent personal workflow statuses.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">GitHub: All States</option>
            <option value="open">GitHub: Open</option>
            <option value="closed">GitHub: Closed</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200"
          >
            <option value="ALL">Personal: All</option>
            {PERSONAL_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, " ")}
              </option>
            ))}
          </select>
        </div>
      </div>

      {analysis && (
        <Card className="border-indigo-500/30 bg-indigo-500/5">
          <div className="flex items-start justify-between">
            <div>
              <span className="font-mono text-[10px] uppercase text-indigo-300">
                AI Issue Analyzer ({String(analysis.data.source || "local")})
              </span>
              <h2 className="mt-0.5 text-sm font-semibold text-white">
                {analysis.issueTitle}
              </h2>
            </div>
            <button
              onClick={() => setAnalysis(null)}
              className="text-xs text-zinc-400 hover:text-white"
            >
              Close
            </button>
          </div>
          <p className="mt-2 text-xs text-zinc-300">{String(analysis.data.summary)}</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <h3 className="text-[11px] font-semibold uppercase text-zinc-400">
                Implementation Plan
              </h3>
              <ul className="mt-1 list-disc pl-4 text-xs text-zinc-300 space-y-1">
                {((analysis.data.implementationPlan as string[]) || []).map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="text-[11px] font-semibold uppercase text-zinc-400">
                Edge Cases &amp; Testing
              </h3>
              <ul className="mt-1 list-disc pl-4 text-xs text-zinc-300 space-y-1">
                {((analysis.data.edgeCases as string[]) || []).map((edge, i) => (
                  <li key={i}>{edge}</li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}

      {loading ? (
        <p className="text-xs text-zinc-400">Loading issues...</p>
      ) : !issues.length ? (
        <EmptyState
          icon={CircleDot}
          title="No issues found"
          description="Connect GitHub and click Sync GitHub to import your assigned issues."
        />
      ) : (
        <div className="space-y-3">
          {issues.map((issue) => (
            <Card key={issue.id} className="p-4">
              <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="min-w-0 max-w-full truncate font-mono text-xs text-zinc-400">
                      {issue.repository?.fullName}#{issue.number}
                    </span>
                    <StatusBadge value={issue.state} />
                    <StatusBadge value={issue.personalStatus} />
                  </div>
                  <a
                    href={issue.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex min-w-0 items-start gap-1.5 text-sm font-medium text-white hover:text-indigo-300"
                  >
                    <span className="min-w-0 break-words">{issue.title}</span>
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-500" />
                  </a>
                </div>

                <div className="flex w-full min-w-0 flex-wrap items-center gap-2 md:w-auto md:min-w-max md:flex-nowrap md:justify-self-end">
                  <select
                    value={issue.personalStatus}
                    onChange={(e) => updatePersonalStatus(issue.id, e.target.value)}
                    className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    {PERSONAL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => runIssueAnalysis(issue)}
                    disabled={analyzingId === issue.id}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{analyzingId === issue.id ? "Analyzing..." : "Analyze"}</span>
                  </button>
                  <button
                    onClick={() => createContributionFromIssue(issue)}
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Track</span>
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
