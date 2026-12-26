import React from "react";
import { clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: Array<string | undefined | null | false>) {
  return twMerge(clsx(inputs));
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border border-white/[0.08] bg-[#111116] p-5 shadow-sm",
        className
      )}
    >
      {children}
    </div>
  );
}

const STATUS_STYLES: Record<string, string> = {
  BACKLOG: "bg-zinc-800/80 text-zinc-300 border-zinc-700/60",
  ASSIGNED: "bg-blue-500/10 text-blue-300 border-blue-500/30",
  IN_PROGRESS: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  BLOCKED: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  READY_FOR_REVIEW: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  COMPLETED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  CANCELLED: "bg-zinc-800 text-zinc-400 border-zinc-700",
  AWAITING_REVIEW: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  CHANGES_REQUESTED: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  APPROVED: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  PASSING: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  FAILING: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  PENDING: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  UNKNOWN: "bg-zinc-800 text-zinc-400 border-zinc-700",
  URGENT: "bg-rose-500/20 text-rose-300 border-rose-500/40",
  HIGH: "bg-orange-500/15 text-orange-300 border-orange-500/30",
  MEDIUM: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  LOW: "bg-zinc-800 text-zinc-300 border-zinc-700",
  open: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  closed: "bg-zinc-800 text-zinc-400 border-zinc-700",
  merged: "bg-violet-500/15 text-violet-300 border-violet-500/30",
};

export function StatusBadge({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const style =
    STATUS_STYLES[value] || "bg-zinc-800 text-zinc-300 border-zinc-700/60";
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium tracking-tight",
        style,
        className
      )}
    >
      {value.replace(/_/g, " ")}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-zinc-900/40 px-6 py-12 text-center">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-indigo-500/10 text-indigo-400">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-zinc-400">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonCard() {
  return (
    <div className="h-28 animate-pulse rounded-xl border border-white/[0.06] bg-zinc-900/60 p-5" />
  );
}

export function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0024 12c0-6.63-5.37-12-12-12z" />
    </svg>
  );
}
