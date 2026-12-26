"use client";

import React, { useEffect, useState } from "react";
import { FolderGit2, Star, GitFork, Plus, ExternalLink } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface RepoItem {
  id: string;
  fullName: string;
  description?: string | null;
  url: string;
  language?: string | null;
  starsCount: number;
  forksCount: number;
  groupType: string;
  notes?: string | null;
}

const GROUPS = ["ALL", "ACTIVE", "PRIORITY", "WOCS", "PERSONAL", "ARCHIVED", "OTHER"];

export default function RepositoriesPage() {
  const [repos, setRepos] = useState<RepoItem[]>([]);
  const [groupFilter, setGroupFilter] = useState("ALL");
  const [fullName, setFullName] = useState("");
  const [groupType, setGroupType] = useState("ACTIVE");
  const [adding, setAdding] = useState(false);

  const loadRepos = () => {
    const params = new URLSearchParams();
    if (groupFilter !== "ALL") params.set("groupType", groupFilter);
    fetch(`/api/repositories?${params.toString()}`)
      .then((r) => r.json())
      .then((d) => setRepos(d.repositories || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadRepos();
  }, [groupFilter]);

  async function handleAddRepo(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.includes("/")) return;
    setAdding(true);
    try {
      const res = await fetch("/api/repositories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName: fullName.trim(), groupType }),
      });
      if (res.ok) {
        setFullName("");
        loadRepos();
      }
    } finally {
      setAdding(false);
    }
  }

  async function updateGroup(id: string, nextGroup: string) {
    await fetch("/api/repositories", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, groupType: nextGroup }),
    });
    setRepos((prev) =>
      prev.map((r) => (r.id === id ? { ...r, groupType: nextGroup } : r))
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">Repositories</h1>
          <p className="text-xs text-zinc-400">
            Organize synced and manually tracked open-source repositories.
          </p>
        </div>
        <form onSubmit={handleAddRepo} className="flex flex-wrap items-center gap-2">
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="owner/repo"
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          <select
            value={groupType}
            onChange={(e) => setGroupType(e.target.value)}
            className="rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1.5 text-xs text-zinc-200"
          >
            {GROUPS.filter((g) => g !== "ALL").map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Repo</span>
          </button>
        </form>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {GROUPS.map((g) => (
          <button
            key={g}
            onClick={() => setGroupFilter(g)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              groupFilter === g
                ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                : "border border-white/[0.06] bg-zinc-900/50 text-zinc-400 hover:text-white"
            }`}
          >
            {g}
          </button>
        ))}
      </div>

      {!repos.length ? (
        <EmptyState
          icon={FolderGit2}
          title="No repositories tracked"
          description="Sync GitHub or add a repository manually using owner/repo format."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {repos.map((repo) => (
            <Card key={repo.id} className="flex flex-col justify-between p-4">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <a
                    href={repo.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-white hover:text-indigo-300"
                  >
                    <span>{repo.fullName}</span>
                    <ExternalLink className="h-3.5 w-3.5 text-zinc-500" />
                  </a>
                  <StatusBadge value={repo.groupType} />
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-zinc-400">
                  {repo.description || "No description provided."}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-white/[0.06] pt-3 text-xs text-zinc-400">
                <div className="flex items-center gap-3">
                  {repo.language && (
                    <span className="font-mono text-[11px] text-indigo-300">
                      {repo.language}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Star className="h-3 w-3" /> {repo.starsCount}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <GitFork className="h-3 w-3" /> {repo.forksCount}
                  </span>
                </div>
                <select
                  value={repo.groupType}
                  onChange={(e) => updateGroup(repo.id, e.target.value)}
                  className="rounded border border-white/10 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300"
                >
                  {GROUPS.filter((g) => g !== "ALL").map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
