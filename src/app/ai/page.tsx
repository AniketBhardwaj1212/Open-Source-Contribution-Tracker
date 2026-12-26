"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, Send, Calendar } from "lucide-react";
import { Card, StatusBadge } from "@/components/ui";

interface ChatMessage {
  id: string;
  role: string;
  content: string;
}

export default function AIAssistantPage() {
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const [sending, setSending] = useState(false);
  const [weeklySummary, setWeeklySummary] = useState<Record<string, unknown> | null>(null);

  useEffect(() => {
    fetch("/api/ai")
      .then((r) => r.json())
      .then((d) => {
        const first = d.conversations?.[0];
        if (first) {
          setConversationId(first.id);
          setMessages(first.messages || []);
        }
      })
      .catch(() => {});
  }, []);

  async function sendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim()) return;
    const text = prompt.trim();
    setPrompt("");
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", content: text },
    ]);
    setSending(true);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "chat", prompt: text, conversationId }),
      });
      const data = await res.json();
      if (data.conversationId) setConversationId(data.conversationId);
      if (data.reply) {
        setMessages((prev) => [
          ...prev,
          { id: `a-${Date.now()}`, role: "assistant", content: data.reply },
        ]);
      }
    } finally {
      setSending(false);
    }
  }

  async function loadWeeklySummary() {
    const res = await fetch("/api/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "weekly_summary" }),
    });
    const data = await res.json();
    if (data.summary) setWeeklySummary(data.summary);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white">AI Contribution Assistant</h1>
          <p className="text-xs text-zinc-400">
            Context-aware open-source engineering assistant backed by your live database records.
          </p>
        </div>
        <button
          onClick={loadWeeklySummary}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/30 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
        >
          <Calendar className="h-3.5 w-3.5" />
          <span>Generate Weekly Summary</span>
        </button>
      </div>

      {weeklySummary && (
        <Card className="border-indigo-500/30 bg-indigo-500/5 p-4">
          <h2 className="text-sm font-semibold text-white">Weekly Contribution Report</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg bg-zinc-900/70 p-3">
              <p className="text-[11px] text-zinc-400">Open Issues</p>
              <p className="font-mono text-lg font-bold text-white">
                {String(weeklySummary.openIssues ?? 0)}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-900/70 p-3">
              <p className="text-[11px] text-zinc-400">Open PRs</p>
              <p className="font-mono text-lg font-bold text-white">
                {String(weeklySummary.openPrs ?? 0)}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-900/70 p-3">
              <p className="text-[11px] text-zinc-400">Merged This Week</p>
              <p className="font-mono text-lg font-bold text-emerald-400">
                {String(weeklySummary.mergedThisWeek ?? 0)}
              </p>
            </div>
            <div className="rounded-lg bg-zinc-900/70 p-3">
              <p className="text-[11px] text-zinc-400">Pending Tasks</p>
              <p className="font-mono text-lg font-bold text-amber-300">
                {String(weeklySummary.pendingContributions ?? 0)}
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className="flex h-[520px] flex-col p-0 overflow-hidden">
        <div className="flex items-center gap-2 border-b border-white/[0.08] px-4 py-3">
          <Sparkles className="h-4 w-4 text-indigo-400" />
          <span className="text-xs font-semibold text-white">Workspace Chat</span>
          <StatusBadge value="CONTEXT_AWARE" className="ml-auto" />
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {!messages.length ? (
            <p className="text-xs text-zinc-500">
              Ask about your next priority, stale issues, PR review comments, or implementation strategies.
            </p>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`max-w-3xl rounded-xl px-4 py-3 text-xs whitespace-pre-wrap ${
                  m.role === "user"
                    ? "ml-auto bg-indigo-600 text-white"
                    : "border border-white/[0.08] bg-zinc-900 text-zinc-200"
                }`}
              >
                {m.content}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={sendChat}
          className="flex items-center gap-2 border-t border-white/[0.08] p-3"
        >
          <input
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask ContribFlow AI what to work on next..."
            className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500"
          />
          <button
            type="submit"
            disabled={sending}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{sending ? "Thinking..." : "Send"}</span>
          </button>
        </form>
      </Card>
    </div>
  );
}
