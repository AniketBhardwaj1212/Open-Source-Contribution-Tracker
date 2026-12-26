"use client";

import React, { useEffect, useState } from "react";
import { Trophy, Plus, ExternalLink } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface ProgramIssue {
  id: string;
  issueNumber: number;
  issueTitle: string;
  issueUrl: string;
  level: string;
  assignedStatus: string;
  prStatus: string;
  completionStatus: string;
  points: number;
}

interface ProgramItem {
  id: string;
  name: string;
  description?: string | null;
  issues: ProgramIssue[];
  stats: {
    totalIssues: number;
    completedIssues: number;
    totalPoints: number;
    potentialPoints: number;
  };
}

export default function WocsPage() {
  const [programs, setPrograms] = useState<ProgramItem[]>([]);
  const [programName, setProgramName] = useState("Winter of Code (WOCS)");
  const [issueTitle, setIssueTitle] = useState("");
  const [issueUrl, setIssueUrl] = useState("");
  const [issueNumber, setIssueNumber] = useState("1");
  const [level, setLevel] = useState("Level 1");
  const [selectedProgramId, setSelectedProgramId] = useState("");

  const loadPrograms = () => {
    fetch("/api/programs")
      .then((r) => r.json())
      .then((d) => {
        const list = d.programs || [];
        setPrograms(list);
        if (list.length && !selectedProgramId) setSelectedProgramId(list[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadPrograms();
  }, []);

  async function createProgram(e: React.FormEvent) {
    e.preventDefault();
    if (!programName.trim()) return;
    const res = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "PROGRAM", name: programName.trim() }),
    });
    if (res.ok) {
      setProgramName("");
      loadPrograms();
    }
  }

  async function addIssueToProgram(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProgramId || !issueTitle.trim() || !issueUrl.trim()) return;
    const points = level === "Level 3" ? 40 : level === "Level 2" ? 25 : 10;
    const res = await fetch("/api/programs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "ISSUE",
        programId: selectedProgramId,
        issueNumber: Number(issueNumber) || 1,
        issueTitle: issueTitle.trim(),
        issueUrl: issueUrl.trim(),
        level,
        points,
      }),
    });
    if (res.ok) {
      setIssueTitle("");
      setIssueUrl("");
      loadPrograms();
    }
  }

  async function toggleComplete(issue: ProgramIssue) {
    const nextStatus =
      issue.completionStatus === "COMPLETED" ? "IN_PROGRESS" : "COMPLETED";
    await fetch("/api/programs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: issue.id, completionStatus: nextStatus }),
    });
    loadPrograms();
  }

  const totalEarnedPoints = programs.reduce(
    (sum, p) => sum + p.stats.totalPoints,
    0
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-white">
            WOCS &amp; Contribution Program Tracker
          </h1>
          <p className="text-xs text-zinc-400">
            Track program repositories, Level 1/2/3 issues, PR submissions, and personal points.
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          <span className="text-xs text-zinc-300">Personal Score:</span>
          <span className="font-mono text-sm font-bold text-white">
            {totalEarnedPoints} pts
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Create Program
          </h2>
          <form onSubmit={createProgram} className="flex gap-2">
            <input
              value={programName}
              onChange={(e) => setProgramName(e.target.value)}
              placeholder="Program name (e.g. WOCS 2026)"
              className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Create</span>
            </button>
          </form>
        </Card>

        <Card className="p-4">
          <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Add Program Issue
          </h2>
          <form onSubmit={addIssueToProgram} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              value={selectedProgramId}
              onChange={(e) => setSelectedProgramId(e.target.value)}
              className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200"
            >
              {programs.length ? (
                programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              ) : (
                <option value="">Create a program first</option>
              )}
            </select>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200"
            >
              <option value="Level 1">Level 1 (10 pts)</option>
              <option value="Level 2">Level 2 (25 pts)</option>
              <option value="Level 3">Level 3 (40 pts)</option>
            </select>
            <input
              value={issueNumber}
              onChange={(e) => setIssueNumber(e.target.value)}
              placeholder="Issue #"
              className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
            <input
              value={issueTitle}
              onChange={(e) => setIssueTitle(e.target.value)}
              placeholder="Issue title"
              className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
            <input
              value={issueUrl}
              onChange={(e) => setIssueUrl(e.target.value)}
              placeholder="https://github.com/owner/repo/issues/1"
              className="sm:col-span-2 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
            />
            <button
              type="submit"
              disabled={!selectedProgramId}
              className="sm:col-span-2 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              Add Issue to Program
            </button>
          </form>
        </Card>
      </div>

      {!programs.length ? (
        <EmptyState
          icon={Trophy}
          title="No contribution programs yet"
          description="Create WOCS or any custom open-source program to track levels, PRs, and points."
        />
      ) : (
        <div className="space-y-4">
          {programs.map((prog) => (
            <Card key={prog.id} className="space-y-3 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-white">{prog.name}</h3>
                  <p className="text-xs text-zinc-400">
                    {prog.stats.completedIssues}/{prog.stats.totalIssues} completed ·{" "}
                    {prog.stats.totalPoints}/{prog.stats.potentialPoints} points
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {prog.issues.map((issue) => (
                  <div
                    key={issue.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-zinc-900/50 px-3 py-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-zinc-400">
                        #{issue.issueNumber}
                      </span>
                      <a
                        href={issue.issueUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-white hover:text-indigo-300"
                      >
                        <span>{issue.issueTitle}</span>
                        <ExternalLink className="h-3 w-3 text-zinc-500" />
                      </a>
                      <StatusBadge value={issue.level} />
                      <span className="font-mono text-[11px] text-amber-300">
                        {issue.points} pts
                      </span>
                    </div>
                    <button
                      onClick={() => toggleComplete(issue)}
                      className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
                    >
                      <StatusBadge value={issue.completionStatus} />
                    </button>
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
