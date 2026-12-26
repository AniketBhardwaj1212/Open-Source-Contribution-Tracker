"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Check, X } from "lucide-react";
import { Card, StatusBadge, GitHubIcon } from "@/components/ui";

interface AuditLogItem {
  id: string;
  actionType: string;
  targetRepo: string;
  targetType: string;
  targetNumber?: number | null;
  payloadJson: string;
  status: string;
  createdAt: string;
}

export default function SettingsPage() {
  const [auth, setAuth] = useState<{
    authenticated: boolean;
    githubAccount: { login: string; isConnected: boolean; scopes: string } | null;
    capabilities: { githubOAuthConfigured: boolean; aiConfigured: boolean };
  } | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [inactiveDays, setInactiveDays] = useState(5);
  const [emailNotifications, setEmailNotifications] = useState(false);

  const loadAll = () => {
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => setAuth(d))
      .catch(() => {});
    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (d.preferences) {
          setInactiveDays(d.preferences.inactiveDaysThreshold ?? 5);
          setEmailNotifications(Boolean(d.preferences.emailNotifications));
        }
      })
      .catch(() => {});
    fetch("/api/audit-actions")
      .then((r) => r.json())
      .then((d) => setAuditLogs(d.auditLogs || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  async function savePreferences(e: React.FormEvent) {
    e.preventDefault();
    await fetch("/api/settings", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inactiveDaysThreshold: inactiveDays,
        emailNotifications,
      }),
    });
    alert("Preferences saved.");
  }

  async function disconnectGitHub() {
    await fetch("/api/auth/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ logout: false }),
    });
    loadAll();
  }

  async function decideAction(id: string, decision: "APPROVE_AND_EXECUTE" | "REJECT") {
    await fetch("/api/audit-actions", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, decision }),
    });
    loadAll();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Settings &amp; Safety Controls</h1>
        <p className="text-xs text-zinc-400">
          Manage GitHub OAuth connectivity, automation thresholds, and external write-action approvals.
        </p>
      </div>

      {/* GitHub Connectivity */}
      <Card className="space-y-3 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <GitHubIcon className="h-5 w-5 text-white" />
            <div>
              <h2 className="text-sm font-semibold text-white">GitHub Connection</h2>
              <p className="text-xs text-zinc-400">
                {auth?.githubAccount?.isConnected
                  ? `Connected as @${auth.githubAccount.login} (scopes: ${auth.githubAccount.scopes || "default"})`
                  : "Not connected. Authorize GitHub to enable repository, issue, and PR synchronization."}
              </p>
            </div>
          </div>
          {auth?.githubAccount?.isConnected ? (
            <button
              onClick={disconnectGitHub}
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              Disconnect GitHub
            </button>
          ) : (
            <div className="flex gap-2">
              <a
                href="/api/auth/github?access=public"
                className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
              >
                Connect (Public Repos Only)
              </a>
              <a
                href="/api/auth/github"
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                Connect (Full Repo Access)
              </a>
            </div>
          )}
        </div>
        <p className="text-[11px] text-zinc-500">
          Least-privilege note: Public-only authorization requests <code>read:user user:email public_repo</code>. Full access adds <code>repo</code> for private repositories and approved write actions.
        </p>
      </Card>

      {/* Preferences */}
      <Card className="p-5">
        <h2 className="mb-3 text-sm font-semibold text-white">
          Notification &amp; Automation Preferences
        </h2>
        <form onSubmit={savePreferences} className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <label className="text-xs text-zinc-300">
              Inactive contribution threshold (days):
              <input
                type="number"
                min={1}
                max={60}
                value={inactiveDays}
                onChange={(e) => setInactiveDays(Number(e.target.value))}
                className="ml-2 w-20 rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-1 text-xs text-white"
              />
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(e) => setEmailNotifications(e.target.checked)}
              />
              Enable optional SMTP email notifications
            </label>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            Save Preferences
          </button>
        </form>
      </Card>

      {/* Safety Approval Queue & Audit Log */}
      <Card className="space-y-3 p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">
            External GitHub Write Approval Queue &amp; Audit Log
          </h2>
        </div>
        <p className="text-xs text-zinc-400">
          ContribFlow never comments, closes issues, or merges PRs without explicit human approval here.
        </p>

        {!auditLogs.length ? (
          <p className="text-xs text-zinc-500">No external write actions recorded yet.</p>
        ) : (
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-zinc-900/50 p-3"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <StatusBadge value={log.actionType} />
                    <span className="font-mono text-xs text-zinc-200">
                      {log.targetRepo}
                      {log.targetNumber ? `#${log.targetNumber}` : ""}
                    </span>
                    <StatusBadge value={log.status} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] text-zinc-500">
                    {log.payloadJson}
                  </p>
                </div>
                {log.status === "PENDING_APPROVAL" && (
                  <div className="flex gap-2">
                    <button
                      onClick={() => decideAction(log.id, "APPROVE_AND_EXECUTE")}
                      className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs text-white hover:bg-emerald-500"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      onClick={() => decideAction(log.id, "REJECT")}
                      className="inline-flex items-center gap-1 rounded bg-zinc-800 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
