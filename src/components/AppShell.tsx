"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CircleDot,
  GitPullRequest,
  FolderGit2,
  ListChecks,
  GitFork,
  Sparkles,
  BarChart3,
  Bell,
  Settings,
  Search,
  RefreshCw,
  Menu,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { cn, GitHubIcon } from "./ui";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/issues", label: "My Issues", icon: CircleDot },
  { href: "/pull-requests", label: "Pull Requests", icon: GitPullRequest },
  { href: "/repositories", label: "Repositories", icon: FolderGit2 },
  { href: "/contributions", label: "Contributions", icon: ListChecks },
  { href: "/open-source", label: "Open Source", icon: GitFork },
  { href: "/ai", label: "AI Assistant", icon: Sparkles },
  { href: "/analytics", label: "Analytics", icon: BarChart3 },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/settings", label: "Settings", icon: Settings },
];

interface AuthState {
  authenticated: boolean;
  user: { username: string; avatarUrl?: string | null } | null;
  githubAccount: {
    login: string;
    isConnected: boolean;
    revokedAt?: string | null;
  } | null;
  capabilities: {
    githubOAuthConfigured: boolean;
    aiConfigured: boolean;
  };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [toast, setToast] = useState<{ type: "ok" | "err"; msg: string } | null>(
    null
  );

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((data) => {
        setAuth(data);
        if (data.authenticated) {
          fetch("/api/notifications")
            .then((nr) => nr.json())
            .then((nd) => setUnreadCount(nd.unreadCount || 0))
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [pathname]);

  async function handleSync() {
    setSyncing(true);
    setToast(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "err", msg: data.error || "Sync failed" });
      } else {
        setToast({
          type: "ok",
          msg: `Synced ${data.summary?.repositoriesSynced ?? 0} repos, ${data.summary?.issuesSynced ?? 0} issues, ${data.summary?.pullRequestsSynced ?? 0} PRs`,
        });
        window.dispatchEvent(new CustomEvent("contribflow:synced"));
      }
    } catch {
      setToast({ type: "err", msg: "Network error during sync" });
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="flex h-[100dvh] min-h-0 overflow-hidden bg-[#09090b] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-[100dvh] w-60 shrink-0 flex-col overflow-y-auto border-r border-white/[0.08] bg-[#0c0d12] lg:flex">
        <div className="flex h-14 items-center gap-2.5 border-b border-white/[0.08] px-5">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-bold text-white shadow-sm">
            CF
          </div>
          <span className="text-sm font-semibold tracking-tight text-white">
            ContribFlow
          </span>
          <span className="ml-auto rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300">
            v1.0
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition-colors",
                  active
                    ? "bg-indigo-500/15 text-indigo-300 border border-indigo-500/25"
                    : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100"
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
                {item.href === "/notifications" && unreadCount > 0 && (
                  <span className="ml-auto rounded-full bg-indigo-500 px-1.5 py-0.5 font-mono text-[10px] text-white">
                    {unreadCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/[0.08] p-3">
          <div className="rounded-lg border border-white/[0.06] bg-zinc-900/60 p-3">
            <div className="flex items-center gap-2 text-xs">
              <span
                className={cn(
                  "h-2 w-2 rounded-full",
                  auth?.githubAccount?.isConnected
                    ? "bg-emerald-400"
                    : "bg-zinc-500"
                )}
              />
              <span className="font-medium text-zinc-200">
                {auth?.githubAccount?.isConnected
                  ? `@${auth.githubAccount.login}`
                  : "GitHub Disconnected"}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-500">
              {auth?.githubAccount?.isConnected
                ? "Real-time sync & webhooks ready"
                : "Connect GitHub to sync repos, issues & PRs"}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-[#0c0d12] p-4 border-r border-white/10">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-semibold text-white">ContribFlow</span>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium",
                      active
                        ? "bg-indigo-500/15 text-indigo-300"
                        : "text-zinc-400 hover:bg-white/[0.04]"
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-white/[0.08] bg-[#09090b]/90 px-4 backdrop-blur-md lg:px-6">
          <button
            onClick={() => setMobileOpen(true)}
            className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:text-white lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-4 w-4" />
          </button>

          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="search"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                window.dispatchEvent(
                  new CustomEvent("contribflow:search", {
                    detail: e.target.value,
                  })
                );
              }}
              placeholder="Search issues, PRs, repositories..."
              className="w-full rounded-lg border border-white/[0.08] bg-zinc-900/70 py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-indigo-500/60 focus:outline-none"
            />
          </div>

          <div className="ml-auto flex items-center gap-2.5">
            {auth?.githubAccount?.isConnected ? (
              <button
                onClick={handleSync}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 transition hover:bg-indigo-500/25 disabled:opacity-50"
              >
                <RefreshCw
                  className={cn("h-3.5 w-3.5", syncing && "animate-spin")}
                />
                <span>{syncing ? "Syncing..." : "Sync GitHub"}</span>
              </button>
            ) : (
              <a
                href="/api/auth/github"
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-indigo-500"
              >
                <GitHubIcon className="h-3.5 w-3.5" />
                <span>Connect GitHub</span>
              </a>
            )}

            <Link
              href="/notifications"
              className="relative rounded-lg border border-white/[0.08] bg-zinc-900/70 p-2 text-zinc-400 hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500 px-1 font-mono text-[9px] text-white">
                  {unreadCount}
                </span>
              )}
            </Link>
          </div>
        </header>

        {toast && (
          <div className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-900 px-4 py-2.5 text-xs lg:mx-6">
            {toast.type === "ok" ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-400" />
            )}
            <span className="text-zinc-200">{toast.msg}</span>
            <button
              onClick={() => setToast(null)}
              className="ml-auto text-zinc-500 hover:text-zinc-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <main className="min-h-0 flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}
