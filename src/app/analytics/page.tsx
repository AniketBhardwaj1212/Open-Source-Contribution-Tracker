"use client";

import React, { useEffect, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { Card } from "@/components/ui";

const COLORS = ["#6366f1", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899", "#06b6d4"];

export default function AnalyticsPage() {
  const [analytics, setAnalytics] = useState<{
    languageDistribution: Array<{ name: string; value: number }>;
    monthlyTrends: Array<{ month: string; opened: number; merged: number }>;
    repoDistribution: Array<{ name: string; count: number }>;
  } | null>(null);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => setAnalytics(d.analytics || null))
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-white">Contribution Analytics</h1>
        <p className="text-xs text-zinc-400">
          Interactive metrics computed from your synced GitHub repositories and pull requests.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card className="h-80">
          <h2 className="mb-3 text-sm font-semibold text-white">
            PRs Opened vs Merged (Monthly)
          </h2>
          {analytics?.monthlyTrends?.length ? (
            <ResponsiveContainer width="100%" height="85%">
              <BarChart data={analytics.monthlyTrends}>
                <XAxis dataKey="month" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    borderColor: "#27272a",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="opened" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="merged" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-zinc-500">
              Sync GitHub pull requests to populate monthly PR trends.
            </p>
          )}
        </Card>

        <Card className="h-80">
          <h2 className="mb-3 text-sm font-semibold text-white">
            Language Distribution
          </h2>
          {analytics?.languageDistribution?.length ? (
            <ResponsiveContainer width="100%" height="85%">
              <PieChart>
                <Pie
                  data={analytics.languageDistribution}
                  dataKey="value"
                  nameKey="name"
                  outerRadius={85}
                  label
                >
                  {analytics.languageDistribution.map((_, index) => (
                    <Cell key={index} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    borderColor: "#27272a",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-zinc-500">
              Sync GitHub repositories to view language distribution.
            </p>
          )}
        </Card>

        <Card className="h-80 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold text-white">
            Repository-wise Contribution Distribution
          </h2>
          {analytics?.repoDistribution?.length ? (
            <ResponsiveContainer width="100%" height="85%">
              <BarChart data={analytics.repoDistribution}>
                <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
                <YAxis stroke="#71717a" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#18181b",
                    borderColor: "#27272a",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="count" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-xs text-zinc-500">
              Repository contribution counts will appear once PRs are synced.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
