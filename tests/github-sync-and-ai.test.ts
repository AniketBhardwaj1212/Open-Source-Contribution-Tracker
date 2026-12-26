// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import {
  derivePullRequestReviewStatus,
  deriveCiStatus,
} from "@/lib/github/sync";
import {
  analyzeIssue,
  computeNextActionRecommendations,
} from "@/lib/ai/service";

// Mock next/headers cookies for API route authorization tests
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => undefined,
    set: () => {},
    delete: () => {},
  }),
}));

describe("GitHub Sync Logic, AI Assistant & API Authorization", () => {
  it("derives PR review status accurately from latest reviewer states", () => {
    expect(derivePullRequestReviewStatus([])).toBe("AWAITING_REVIEW");
    expect(
      derivePullRequestReviewStatus([
        { author: "alice", state: "CHANGES_REQUESTED", submittedAt: "2026-01-01T10:00:00Z" },
        { author: "alice", state: "APPROVED", submittedAt: "2026-01-02T10:00:00Z" },
      ])
    ).toBe("APPROVED");
    expect(
      derivePullRequestReviewStatus([
        { author: "alice", state: "APPROVED", submittedAt: "2026-01-01T10:00:00Z" },
        { author: "bob", state: "CHANGES_REQUESTED", submittedAt: "2026-01-02T10:00:00Z" },
      ])
    ).toBe("CHANGES_REQUESTED");
  });

  it("derives CI check status accurately", () => {
    expect(deriveCiStatus([])).toBe("UNKNOWN");
    expect(
      deriveCiStatus([
        { status: "completed", conclusion: "success" },
        { status: "completed", conclusion: "failure" },
      ])
    ).toBe("FAILING");
    expect(
      deriveCiStatus([
        { status: "completed", conclusion: "success" },
        { status: "in_progress", conclusion: null },
      ])
    ).toBe("PENDING");
    expect(
      deriveCiStatus([{ status: "completed", conclusion: "success" }])
    ).toBe("PASSING");
  });

  it("analyzes issues deterministically when no AI API key is configured", async () => {
    const result = await analyzeIssue({
      repoFullName: "org/nexus",
      number: 141,
      title: "Fix workspace view selection bug",
      body: "Switching views resets selected project",
      labels: ["bug"],
    });
    expect(result.source).toBe("deterministic");
    expect(result.implementationPlan.length).toBeGreaterThan(2);
    expect(result.summary).toContain("org/nexus#141");
  });

  it("prioritizes failing CI and stale issues in next-action recommendations", () => {
    const oldDate = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    const recs = computeNextActionRecommendations({
      issues: [
        {
          id: "i1",
          number: 10,
          title: "Stale issue",
          url: "https://github.com/a/b/issues/10",
          state: "open",
          personalStatus: "ASSIGNED",
          lastActivityAt: oldDate,
          repoFullName: "a/b",
        },
      ],
      pullRequests: [
        {
          id: "p1",
          number: 22,
          title: "Fix auth",
          url: "https://github.com/a/b/pull/22",
          state: "open",
          reviewStatus: "CHANGES_REQUESTED",
          ciStatus: "FAILING",
          lastActivityAt: new Date(),
          repoFullName: "a/b",
        },
      ],
    });
    expect(recs.some((r) => r.priority === "URGENT")).toBe(true);
    expect(recs.some((r) => r.title.includes("stale issue #10"))).toBe(true);
  });

  it("rejects unauthenticated requests to protected API routes with 401", async () => {
    const { GET: getRepos } = await import("@/app/api/repositories/route");
    const { GET: getIssues } = await import("@/app/api/issues/route");
    const { GET: getContribs } = await import("@/app/api/contributions/route");

    const r1 = await getRepos(new Request("http://localhost/api/repositories"));
    const r2 = await getIssues(new Request("http://localhost/api/issues"));
    const r3 = await getContribs();

    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
    expect(r3.status).toBe(401);
  });
});
