"use client";

import React, { useEffect, useState } from "react";
import { ListChecks, Plus, CheckSquare, Square, Trash2 } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface ContributionTask {
  id: string;
  title: string;
  isCompleted: boolean;
}

interface ContributionItem {
  id: string;
  title: string;
  personalStatus: string;
  priority: string;
  category: string;
  progressPercent: number;
  timeInvestedMinutes: number;
  notes?: string | null;
  deadline?: string | null;
  repository?: { id: string; fullName: string } | null;
  tasks: ContributionTask[];
}

export default function ContributionsPage() {
  const [contributions, setContributions] = useState<ContributionItem[]>([]);
  const [repos, setRepos] = useState<Array<{ id: string; fullName: string }>>([]);
  const [title, setTitle] = useState("");
  const [repoId, setRepoId] = useState("");
  const [priority, setPriority] = useState("MEDIUM");

  const loadAll = () => {
    fetch("/api/contributions")
      .then((r) => r.json())
      .then((d) => setContributions(d.contributions || []))
      .catch(() => {});
    fetch("/api/repositories")
      .then((r) => r.json())
      .then((d) => {
        const list = d.repositories || [];
        setRepos(list);
        if (list.length && !repoId) setRepoId(list[0].id);
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !repoId) return;
    const res = await fetch("/api/contributions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repositoryId: repoId, title: title.trim(), priority }),
    });
    if (res.ok) {
      setTitle("");
      loadAll();
    }
  }

  async function toggleTask(contributionId: string, toggleTaskId: string) {
    const res = await fetch("/api/contributions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: contributionId, toggleTaskId }),
    });
    if (res.ok) {
      const data = await res.json();
      setContributions((prev) =>
        prev.map((c) =>
          c.id === contributionId ? { ...c, ...data.contribution } : c
        )
      );
    }
  }

  async function deleteContribution(id: string) {
    await fetch(`/api/contributions?id=${id}`, { method: "DELETE" });
    setContributions((prev) => prev.filter((c) => c.id !== id));
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-white">Contribution Workspace</h1>
        <p className="text-xs text-zinc-400">
          Manage checklists, personal statuses, deadlines, and notes for every contribution.
        </p>
      </div>

      <Card className="p-4">
        <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-2.5">
          <select
            value={repoId}
            onChange={(e) => setRepoId(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200"
          >
            {repos.length ? (
              repos.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName}
                </option>
              ))
            ) : (
              <option value="">Add a repository first</option>
            )}
          </select>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. #141 — Preserve selected project when switching workspace views"
            className="flex-1 min-w-60 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-200"
          >
            <option value="LOW">LOW</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="HIGH">HIGH</option>
            <option value="URGENT">URGENT</option>
          </select>
          <button
            type="submit"
            disabled={!repoId}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Contribution</span>
          </button>
        </form>
      </Card>

      {!contributions.length ? (
        <EmptyState
          icon={ListChecks}
          title="No tracked contributions"
          description="Create a contribution workspace above to start tracking your development checklist."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {contributions.map((c) => (
            <Card key={c.id} className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-[11px] text-zinc-400">
                    {c.repository?.fullName}
                  </p>
                  <h2 className="text-sm font-semibold text-white">{c.title}</h2>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={c.priority} />
                  <StatusBadge value={c.personalStatus} />
                  <button
                    onClick={() => deleteContribution(c.id)}
                    className="rounded p-1 text-zinc-500 hover:text-rose-400"
                    title="Delete contribution"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px] text-zinc-400">
                  <span>Progress</span>
                  <span className="font-mono">{c.progressPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${c.progressPercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                {c.tasks.map((task) => (
                  <button
                    key={task.id}
                    onClick={() => toggleTask(c.id, task.id)}
                    className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-xs hover:bg-white/[0.04]"
                  >
                    {task.isCompleted ? (
                      <CheckSquare className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <Square className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    )}
                    <span
                      className={
                        task.isCompleted
                          ? "text-zinc-500 line-through"
                          : "text-zinc-200"
                      }
                    >
                      {task.title}
                    </span>
                  </button>
                ))}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
