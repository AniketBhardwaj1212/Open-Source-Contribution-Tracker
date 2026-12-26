"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Code2,
  Copy,
  ExternalLink,
  GitFork,
  RefreshCw,
  Search,
  Star,
} from "lucide-react";
import { Card, EmptyState } from "@/components/ui";
import { filterAndSortForks, type ForkRepository } from "@/lib/open-source/explorer";

interface ExplorerResponse {
  githubConnected: boolean;
  totalPublicForks: number;
  repositories: ForkRepository[];
  error?: string;
}

const PAGE_SIZE = 9;

function ForkCard({ repository }: { repository: ForkRepository }) {
  const [copied, setCopied] = useState(false);
  const upstreamName = repository.sourceFullName ?? repository.parentFullName;
  const upstreamUrl = repository.sourceUrl ?? repository.parentUrl;
  const updated = repository.githubUpdatedAt ? new Date(repository.githubUpdatedAt) : null;
  const updatedLabel = updated && !Number.isNaN(updated.getTime())
    ? updated.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
    : "Not available";

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(repository.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Card className="group flex min-h-64 flex-col p-4 transition duration-200 hover:-translate-y-0.5 hover:border-indigo-500/30 hover:bg-[#14141b]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <a href={repository.url} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-white transition hover:text-indigo-300">
            <span className="truncate">{repository.fullName}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
          </a>
          <p className="mt-1.5 line-clamp-2 min-h-8 text-xs leading-5 text-zinc-400">
            {repository.description || "No description provided."}
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium uppercase tracking-wide text-emerald-300">
          Public
        </span>
      </div>

      <div className="mt-4 rounded-lg border border-white/[0.06] bg-black/10 px-3 py-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
          <GitFork className="h-3 w-3" /> Original upstream
        </div>
        {upstreamName && upstreamUrl ? (
          <a href={upstreamUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 text-xs font-medium text-indigo-300 hover:text-indigo-200">
            <span className="truncate">{upstreamName}</span>
            <ArrowUpRight className="h-3 w-3 shrink-0" />
          </a>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">Upstream details are not available yet.</p>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-zinc-400">
        {repository.language && <span className="inline-flex items-center gap-1.5"><Code2 className="h-3 w-3 text-indigo-300" />{repository.language}</span>}
        <span className="inline-flex items-center gap-1"><Star className="h-3 w-3 text-amber-300" />{repository.starsCount.toLocaleString()}</span>
        <span className="inline-flex items-center gap-1"><GitFork className="h-3 w-3" />{repository.forksCount.toLocaleString()}</span>
        <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{updatedLabel}</span>
      </div>

      <div className="mt-auto flex items-center gap-2 border-t border-white/[0.06] pt-4">
        <a href={repository.url} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-500/15 px-3 py-2 text-[11px] font-medium text-indigo-200 transition hover:bg-indigo-500/25">
          Open Fork <ExternalLink className="h-3 w-3" />
        </a>
        {upstreamUrl && <a href={upstreamUrl} target="_blank" rel="noreferrer" aria-label={`Visit original repository ${upstreamName}`} title="Visit original repository" className="inline-flex items-center justify-center rounded-lg border border-white/10 px-2.5 py-2 text-zinc-300 transition hover:bg-white/[0.05] hover:text-white"><ArrowUpRight className="h-3.5 w-3.5" /></a>}
        <button onClick={copyUrl} aria-label="Copy repository URL" title="Copy repository URL" className="inline-flex items-center justify-center rounded-lg border border-white/10 px-2.5 py-2 text-zinc-300 transition hover:bg-white/[0.05] hover:text-white">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
    </Card>
  );
}

function LoadingCards() {
  return <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-64 animate-pulse rounded-xl border border-white/[0.06] bg-zinc-900/60" />)}</div>;
}

export default function OpenSourcePage() {
  const [repositories, setRepositories] = useState<ForkRepository[]>([]);
  const [githubConnected, setGitHubConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncWarning, setSyncWarning] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("ALL");
  const [sort, setSort] = useState<"updated" | "name" | "stars">("updated");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const loadRepositories = useCallback(async (refreshFromGitHub: boolean) => {
    setError(null);
    setSyncWarning(null);
    try {
      const response = await fetch("/api/open-source");
      const payload = await response.json() as ExplorerResponse;
      if (!response.ok) throw new Error(payload.error || "Open Source repositories could not be loaded.");
      setRepositories(payload.repositories);
      setGitHubConnected(payload.githubConnected);

      if (refreshFromGitHub && payload.githubConnected) {
        setSyncing(true);
        try {
          const syncResponse = await fetch("/api/open-source", { method: "POST" });
          const syncPayload = await syncResponse.json() as ExplorerResponse & { summary?: { errors?: string[] } };
          if (!syncResponse.ok && syncResponse.status !== 207) {
            throw new Error(syncPayload.error || "GitHub repository synchronization failed.");
          }
          if (syncPayload.summary?.errors?.length) {
            setSyncWarning(`Some repositories could not be refreshed: ${syncPayload.summary.errors.join("; ")}`);
          }
          const refreshed = await fetch("/api/open-source");
          const refreshedPayload = await refreshed.json() as ExplorerResponse;
          if (!refreshed.ok) throw new Error(refreshedPayload.error || "Could not reload synchronized repositories.");
          setRepositories(refreshedPayload.repositories);
        } catch (syncError) {
          setSyncWarning(syncError instanceof Error ? syncError.message : "GitHub repository synchronization failed.");
        } finally {
          setSyncing(false);
        }
      }
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Open Source repositories could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadRepositories(true), 0);
    const onSync = () => void loadRepositories(false);
    window.addEventListener("contribflow:synced", onSync);
    return () => {
      window.clearTimeout(initialLoad);
      window.removeEventListener("contribflow:synced", onSync);
    };
  }, [loadRepositories]);

  const languages = useMemo(() => Array.from(new Set(repositories.map((repo) => repo.language ?? "Other"))).sort(), [repositories]);
  const filteredRepositories = useMemo(() => filterAndSortForks(repositories, { search, language, sort }), [repositories, search, language, sort]);
  const visibleRepositories = filteredRepositories.slice(0, visibleCount);

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-indigo-500/20 bg-indigo-500/10 text-indigo-300"><GitFork className="h-4 w-4" /></div>
            <h1 className="text-xl font-semibold tracking-tight text-white">Open Source</h1>
          </div>
          <p className="mt-2 text-xs text-zinc-400">Explore and manage your public open-source forks.</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#111116] px-4 py-2.5">
            <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500">Total Public Forks</p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums text-white">{repositories.length}</p>
          </div>
          <button onClick={() => void loadRepositories(true)} disabled={syncing || loading} className="inline-flex items-center gap-2 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-3.5 py-2.5 text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/25 disabled:cursor-not-allowed disabled:opacity-60">
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing..." : "Sync GitHub"}
          </button>
        </div>
      </section>

      {!githubConnected && !loading && <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200">Connect GitHub to refresh your public forks. Displayed repositories are the last successfully synchronized results.</div>}
      {syncWarning && <div role="status" className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3 text-xs text-amber-200">{syncWarning}</div>}

      <section className="flex flex-col gap-2 sm:flex-row">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(event) => { setSearch(event.target.value); setVisibleCount(PAGE_SIZE); }} placeholder="Search by repository name or description..." className="w-full rounded-lg border border-white/[0.08] bg-zinc-900/70 py-2.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/50 focus:outline-none" />
        </label>
        <select aria-label="Filter by programming language" value={language} onChange={(event) => { setLanguage(event.target.value); setVisibleCount(PAGE_SIZE); }} className="rounded-lg border border-white/[0.08] bg-zinc-900/70 px-3 py-2.5 text-xs text-zinc-200">
          <option value="ALL">All languages</option>
          {languages.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select aria-label="Sort repositories" value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} className="rounded-lg border border-white/[0.08] bg-zinc-900/70 px-3 py-2.5 text-xs text-zinc-200">
          <option value="updated">Recently updated</option>
          <option value="name">Alphabetical</option>
          <option value="stars">Most stars</option>
        </select>
      </section>

      {error ? (
        <Card className="border-rose-500/25 bg-rose-500/5">
          <h2 className="text-sm font-semibold text-rose-100">Repositories unavailable</h2>
          <p className="mt-1.5 text-xs text-rose-200/80">{error}</p>
          <button onClick={() => { setLoading(true); void loadRepositories(true); }} className="mt-4 rounded-lg border border-white/10 px-3 py-2 text-xs text-zinc-200 hover:bg-white/5">Retry</button>
        </Card>
      ) : loading ? (
        <LoadingCards />
      ) : visibleRepositories.length === 0 ? (
        <EmptyState icon={GitFork} title={search || language !== "ALL" ? "No matching forks" : "No public forks found"} description={search || language !== "ALL" ? "Try changing your search or language filter." : "Your public forks will appear here after GitHub synchronization."} action={!githubConnected ? <a href="/api/auth/github" className="rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-500">Connect GitHub</a> : undefined} />
      ) : (
        <>
          <p className="text-[11px] text-zinc-500">Showing {visibleRepositories.length} of {filteredRepositories.length} public forks</p>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visibleRepositories.map((repository) => <ForkCard key={repository.id} repository={repository} />)}
          </div>
          {visibleCount < filteredRepositories.length && <div className="flex justify-center"><button onClick={() => setVisibleCount((count) => count + PAGE_SIZE)} className="rounded-lg border border-white/10 bg-zinc-900/60 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white">Load more repositories</button></div>}
        </>
      )}
    </div>
  );
}
