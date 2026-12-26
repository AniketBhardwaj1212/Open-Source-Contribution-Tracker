"use client";

import React, { useEffect, useState } from "react";
import { Bell, Check, Clock, X, ExternalLink } from "lucide-react";
import { Card, StatusBadge, EmptyState } from "@/components/ui";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  message: string;
  linkUrl?: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);

  const load = () => {
    fetch("/api/notifications")
      .then((r) => r.json())
      .then((d) => setItems(d.notifications || []))
      .catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  async function act(action: "READ" | "READ_ALL" | "DISMISS" | "SNOOZE", id?: string) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, id }),
    });
    load();
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-white">Notifications</h1>
          <p className="text-xs text-zinc-400">
            Alerts for new assignments, PR reviews, CI failures, and stale contributions.
          </p>
        </div>
        {items.length > 0 && (
          <button
            onClick={() => act("READ_ALL")}
            className="rounded-lg border border-white/10 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800"
          >
            Mark All Read
          </button>
        )}
      </div>

      {!items.length ? (
        <EmptyState
          icon={Bell}
          title="No active notifications"
          description="You're all caught up. New GitHub events and stale reminders will appear here."
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <Card
              key={n.id}
              className={`flex flex-wrap items-center justify-between gap-3 p-4 ${
                n.isRead ? "opacity-70" : "border-indigo-500/30"
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <StatusBadge value={n.type} />
                  <span className="text-xs font-semibold text-white">{n.title}</span>
                </div>
                <p className="text-xs text-zinc-400">{n.message}</p>
                {n.linkUrl && (
                  <a
                    href={n.linkUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-indigo-400 hover:underline"
                  >
                    <span>View on GitHub</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {!n.isRead && (
                  <button
                    onClick={() => act("READ", n.id)}
                    className="rounded border border-white/10 p-1.5 text-zinc-300 hover:bg-zinc-800"
                    title="Mark read"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => act("SNOOZE", n.id)}
                  className="rounded border border-white/10 p-1.5 text-zinc-300 hover:bg-zinc-800"
                  title="Snooze 24h"
                >
                  <Clock className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => act("DISMISS", n.id)}
                  className="rounded border border-white/10 p-1.5 text-zinc-400 hover:text-rose-400"
                  title="Dismiss"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
