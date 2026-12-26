// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { safeJson } from "@/lib/api/json";
import { calculateDashboardOverview } from "@/lib/dashboard/stats";
import { githubIdToBigInt } from "@/lib/github/ids";
import { filterAndSortForks, isPublicOwnedFork } from "@/lib/open-source/explorer";
import {
  derivePullRequestReviewStatus,
  normalizePullRequestState,
  runSyncResources,
  syncIssues,
  syncPublicForks,
  syncPullRequests,
  syncRepositories,
} from "@/lib/github/sync";

const dbState = vi.hoisted(() => ({
  repositories: [] as Array<Record<string, unknown>>,
  issues: [] as Array<Record<string, unknown>>,
  pullRequests: [] as Array<Record<string, unknown>>,
  reviews: [] as Array<Record<string, unknown>>,
}));
vi.mock("@/prisma/db", () => ({
  db: {
    orm: {
      public: {
        Repository: {
          where: (criteria: Record<string, unknown>) => ({
            all: async () => dbState.repositories.filter((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ),
            first: async () => dbState.repositories.find((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ) ?? null,
            update: async (values: Record<string, unknown>) => {
              const row = dbState.repositories.find((entry) => entry.id === criteria.id)!;
              Object.assign(row, values);
              return row;
            },
          }),
          create: async (values: Record<string, unknown>) => {
            const row = { id: `repo-${dbState.repositories.length + 1}`, ...values };
            dbState.repositories.push(row);
            return row;
          },
        },
        Issue: {
          where: (criteria: Record<string, unknown>) => ({
            all: async () => dbState.issues.filter((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ),
            first: async () => dbState.issues.find((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ) ?? null,
            update: async (values: Record<string, unknown>) => {
              const row = dbState.issues.find((entry) => entry.id === criteria.id)!;
              Object.assign(row, values);
              return row;
            },
          }),
          create: async (values: Record<string, unknown>) => {
            const row = { id: `issue-${dbState.issues.length + 1}`, ...values };
            dbState.issues.push(row);
            return row;
          },
        },
        PullRequest: {
          where: (criteria: Record<string, unknown>) => ({
            first: async () => dbState.pullRequests.find((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ) ?? null,
            update: async (values: Record<string, unknown>) => {
              const row = dbState.pullRequests.find((entry) => entry.id === criteria.id)!;
              Object.assign(row, values);
              return row;
            },
          }),
          create: async (values: Record<string, unknown>) => {
            const row = { id: `pr-${dbState.pullRequests.length + 1}`, ...values };
            dbState.pullRequests.push(row);
            return row;
          },
        },
        PullRequestReview: {
          where: (criteria: Record<string, unknown>) => ({
            first: async () => dbState.reviews.find((row) =>
              Object.entries(criteria).every(([key, value]) => row[key] === value)
            ) ?? null,
          }),
          create: async (values: Record<string, unknown>) => {
            const row = { id: `review-${dbState.reviews.length + 1}`, ...values };
            dbState.reviews.push(row);
            return row;
          },
        },
      },
    },
  },
}));
vi.mock("@/lib/notifications/service", () => ({
  createNotificationSafe: async () => false,
}));

describe("GitHub identifier and dashboard hardening", () => {
  it("records a failed resource while allowing other sync resources to finish", async () => {
    const result = await runSyncResources({
      repositories: async () => { throw new Error("API timeout"); },
      issues: async () => ({ issuesSynced: 2, notificationsCreated: 1 }),
      pullRequests: async () => ({ pullRequestsSynced: 3, notificationsCreated: 0 }),
    });
    expect(result).toMatchObject({
      repositoriesSynced: 0,
      issuesSynced: 2,
      pullRequestsSynced: 3,
      notificationsCreated: 1,
      errors: ["Repositories: API timeout"],
    });
  });

  it("keeps a useful status in sync failures with an empty upstream message", async () => {
    const result = await runSyncResources({
      repositories: async () => { throw Object.assign(new Error(""), { status: 500 }); },
      issues: async () => ({ issuesSynced: 0, notificationsCreated: 0 }),
      pullRequests: async () => ({ pullRequestsSynced: 0, notificationsCreated: 0 }),
    });
    expect(result.errors).toEqual(["Repositories: GitHub API request failed (HTTP 500)"]);
  });

  it("preserves GitHub error status and response details while redacting credential fields", async () => {
    const result = await runSyncResources({
      repositories: async () => { throw Object.assign(new Error(""), {
        status: 403,
        response: { data: { message: "Resource not accessible", authorization: "secret-token" } },
      }); },
      issues: async () => ({ issuesSynced: 0, notificationsCreated: 0 }),
      pullRequests: async () => ({ pullRequestsSynced: 0, notificationsCreated: 0 }),
    });
    expect(result.errors[0]).toContain("HTTP 403");
    expect(result.errors[0]).toContain("Resource not accessible");
    expect(result.errors[0]).not.toContain("secret-token");
  });

  it("persists large repository IDs and avoids duplicates across paginated sources", async () => {
    dbState.repositories.length = 0;
    const repo = {
      id: 5_532_300_580,
      name: "project",
      full_name: "owner/project",
      owner: { login: "owner" },
      html_url: "https://github.com/owner/project",
    };
    const ctx = {
      userId: "user-1",
      login: "owner",
      accountId: "account-1",
      octokit: {
        paginate: async (endpoint: (options: unknown) => Promise<{ data: unknown[] }>, options: unknown) =>
          (await endpoint(options)).data,
        repos: { listForAuthenticatedUser: async () => ({ data: [repo] }) },
        activity: { listReposStarredByAuthenticatedUser: async () => ({ data: [repo] }) },
      },
    } as never;

    expect(await syncRepositories(ctx)).toBe(2);
    expect(dbState.repositories).toHaveLength(1);
    expect(dbState.repositories[0].githubRepoId).toBe(BigInt("5532300580"));
  });

  it("syncs only public forks owned by the authenticated user and keeps upstream metadata", async () => {
    dbState.repositories.length = 0;
    dbState.repositories.push({
      id: "old-private-fork", userId: "user-1", fullName: "me/now-private",
      isOwned: true, isFork: true, isPrivate: false,
    });
    const makeRepo = (overrides: Record<string, unknown>) => ({
      id: 5_532_300_580,
      name: "forked-project",
      full_name: "me/forked-project",
      owner: { login: "me" },
      html_url: "https://github.com/me/forked-project",
      fork: true,
      private: false,
      visibility: "public",
      parent: { full_name: "dev/parent-project", html_url: "https://github.com/dev/parent-project" },
      source: { full_name: "origin/original-project", html_url: "https://github.com/origin/original-project" },
      ...overrides,
    });
    const repos = [
      makeRepo({ parent: null, source: null }),
      makeRepo({ id: 5_532_300_581, full_name: "me/private-fork", name: "private-fork", private: true, visibility: "private" }),
      makeRepo({ id: 5_532_300_582, full_name: "me/original", name: "original", fork: false }),
      makeRepo({ id: 5_532_300_583, full_name: "someone-else/fork", owner: { login: "someone-else" } }),
    ];
    const ctx = {
      userId: "user-1", login: "me", accountId: "account-1",
      octokit: {
        paginate: async (_endpoint: unknown, options: Record<string, unknown>) => {
          expect(options).toMatchObject({ visibility: "public", affiliation: "owner", per_page: 100 });
          return repos; // Octokit paginator combines each response page
        },
        repos: {
          listForAuthenticatedUser: vi.fn(),
          get: vi.fn(async () => ({ data: makeRepo({}) })),
        },
      },
    } as never;

    const first = await syncPublicForks(ctx);
    const second = await syncPublicForks(ctx);
    expect(first).toMatchObject({ repositoriesReceived: 4, publicOwnedForks: 1, repositoriesSynced: 4, errors: [] });
    expect(second.repositoriesSynced).toBe(4);
    expect(dbState.repositories).toHaveLength(5);
    expect(dbState.repositories.find((repo) => repo.fullName === "me/forked-project")).toMatchObject({
      userId: "user-1",
      isOwned: true,
      isFork: true,
      isPrivate: false,
      parentFullName: "dev/parent-project",
      sourceFullName: "origin/original-project",
      sourceUrl: "https://github.com/origin/original-project",
    });
    expect(dbState.repositories.find((repo) => repo.id === "old-private-fork")?.isPrivate).toBe(true);
  });

  it("surfaces GitHub errors from the public fork pagination request", async () => {
    const ctx = {
      userId: "user-1", login: "me", accountId: "account-1",
      octokit: {
        paginate: async () => { throw Object.assign(new Error("API rate limit exceeded"), { status: 403 }); },
        repos: { listForAuthenticatedUser: vi.fn() },
      },
    } as never;
    await expect(syncPublicForks(ctx)).rejects.toMatchObject({ status: 403, message: "API rate limit exceeded" });
  });

  it("searches, filters languages, sorts results, and returns an empty set when no fork matches", () => {
    const makeFork = (name: string, language: string | null, starsCount: number, githubUpdatedAt: string) => ({
      id: name, name, fullName: `me/${name}`, description: `${name} tools`, owner: "me",
      url: `https://github.com/me/${name}`, language, starsCount, forksCount: 1,
      isOwned: true, isFork: true, isPrivate: false,
      parentFullName: null, parentUrl: null, sourceFullName: null, sourceUrl: null, githubUpdatedAt,
    });
    const forks = [makeFork("zeta", "TypeScript", 4, "2026-01-02"), makeFork("alpha", "Rust", 12, "2026-01-01")];
    expect(isPublicOwnedFork({ fork: true, private: false, visibility: "public", owner: { login: "ME" } }, "me")).toBe(true);
    expect(isPublicOwnedFork({ fork: true, private: true, visibility: "private", owner: { login: "me" } }, "me")).toBe(false);
    expect(filterAndSortForks(forks, { search: "ZETA", language: "ALL", sort: "name" }).map((repo) => repo.name)).toEqual(["zeta"]);
    expect(filterAndSortForks(forks, { search: "", language: "Rust", sort: "stars" }).map((repo) => repo.name)).toEqual(["alpha"]);
    expect(filterAndSortForks(forks, { search: "missing", language: "ALL", sort: "updated" })).toEqual([]);
    expect(filterAndSortForks(forks, { search: "", language: "ALL", sort: "stars" }).map((repo) => repo.name)).toEqual(["alpha", "zeta"]);
  });

  it("syncs assigned issues and preserves manually maintained issue progress", async () => {
    dbState.repositories.length = 0;
    dbState.issues.length = 0;
    dbState.repositories.push({
      id: "repo-1", userId: "user-1", fullName: "owner/project", owner: "owner",
      name: "project", defaultBranch: "main", groupType: "ACTIVE", isOwned: true,
      isStarred: false, starsCount: 0, forksCount: 0, openIssuesCount: 0,
    });
    dbState.issues.push({
      id: "issue-1", userId: "user-1", repositoryId: "repo-1", number: 7, state: "open",
      personalStatus: "IN_PROGRESS", isAssignedToUser: true,
    });
    dbState.issues.push({
      id: "issue-stale", userId: "user-1", repositoryId: "repo-1", number: 99, state: "open",
      personalStatus: "IN_PROGRESS", isAssignedToUser: true,
    });
    const issue = {
      id: 5_532_300_581,
      number: 7,
      title: "Fix regression",
      repository_url: "https://api.github.com/repos/owner/project",
      html_url: "https://github.com/owner/project/issues/7",
      state: "closed",
      body: null,
      updated_at: "2026-01-02T00:00:00Z",
      created_at: "2026-01-01T00:00:00Z",
      comments: 0,
      labels: [],
      assignees: [{ login: "me" }],
      repository: {
        id: 5_532_300_580,
        name: "project",
        full_name: "owner/project",
        owner: { login: "owner" },
        html_url: "https://github.com/owner/project",
      },
    };
    const ctx = {
      userId: "user-1", login: "me", accountId: "account-1",
      octokit: {
        paginate: async (endpoint: (options: unknown) => Promise<{ data: unknown }>, options: { q: string; per_page: number }) => {
          expect(options).toEqual({ q: "is:issue assignee:me", per_page: 100 });
          const data = (await endpoint(options)).data as { items?: unknown[] } | unknown[];
          return Array.isArray(data) ? data : data.items ?? [];
        },
        search: { issuesAndPullRequests: async () => ({ data: { items: [{ ...issue, repository_url: "https://api.github.com/repos/owner/project" }] } }) },
        repos: { get: async () => ({ data: issue.repository }) },
      },
    } as never;

    const result = await syncIssues(ctx);
    expect(result.issuesSynced).toBe(1);
    expect(dbState.issues[0].githubIssueId).toBe(BigInt("5532300581"));
    expect(dbState.issues[0].state).toBe("closed");
    expect(dbState.issues[0].personalStatus).toBe("IN_PROGRESS");
    expect(dbState.issues[1].isAssignedToUser).toBe(false);
    expect(dbState.issues[1].personalStatus).toBe("IN_PROGRESS");
  });

  it("syncs paginated issues across repositories, excludes PRs, maps login case-insensitively, and avoids duplicates", async () => {
    dbState.repositories.length = 0;
    dbState.issues.length = 0;
    const issue = (number: number, repository: string, id: number, state: string) => ({
      id, number, title: `Issue ${number}`, html_url: `https://github.com/owner/${repository}/issues/${number}`,
      state, body: null, updated_at: "2026-01-02T00:00:00Z", created_at: "2026-01-01T00:00:00Z",
      comments: 0, labels: [], assignees: [{ login: "Me" }],
      repository_url: `https://api.github.com/repos/owner/${repository}`,
      repository: { id: 9_000_000_000 + number, name: repository, full_name: `owner/${repository}`, owner: { login: "owner" }, html_url: `https://github.com/owner/${repository}` },
    });
    const items = [
      issue(1, "alpha", 8_000_000_001, "open"),
      issue(2, "beta", 8_000_000_002, "closed"),
      { ...issue(3, "beta", 8_000_000_003, "open"), pull_request: { url: "https://api.github.com/repos/owner/beta/pulls/3" } },
    ];
    const ctx = {
      userId: "mapped-user", login: "me", accountId: "account-1",
      octokit: {
        paginate: async (_endpoint: unknown, options: { q: string; per_page: number }) => {
          expect(options).toEqual({ q: "is:issue assignee:me", per_page: 100 });
          return items; // represents all pages collected by Octokit's paginator
        },
        search: { issuesAndPullRequests: async () => ({ data: { items } }) },
        repos: { get: async ({ repo }: { repo: string }) => ({ data: {
          id: repo === "alpha" ? 9_000_000_001 : 9_000_000_002,
          name: repo, full_name: `owner/${repo}`, owner: { login: "owner" }, html_url: `https://github.com/owner/${repo}`,
        } }) },
      },
    } as never;

    expect(await syncIssues(ctx)).toMatchObject({ issuesSynced: 2 });
    expect(await syncIssues(ctx)).toMatchObject({ issuesSynced: 2 });
    expect(dbState.issues).toHaveLength(2);
    expect(dbState.issues.map((row) => row.userId)).toEqual(["mapped-user", "mapped-user"]);
    expect(dbState.issues.every((row) => row.isAssignedToUser === true)).toBe(true);
    expect(dbState.issues.map((row) => row.state)).toEqual(["open", "closed"]);
  });

  it("serializes 64-bit GitHub identifiers as exact decimal strings", async () => {
    expect(githubIdToBigInt("9007199254740993")).toBe(BigInt("9007199254740993"));
    expect(() => githubIdToBigInt(Number.MAX_SAFE_INTEGER + 1)).toThrow(/safe integer range/);
    const response = safeJson({ githubRepoId: BigInt("5532300580") });
    expect(await response.json()).toEqual({ githubRepoId: "5532300580" });
  });

  it("syncs open, closed, and merged PRs, reviews, and prevents duplicates", async () => {
    dbState.repositories.length = 0;
    dbState.pullRequests.length = 0;
    dbState.reviews.length = 0;
    dbState.repositories.push({
      id: "repo-1", userId: "user-1", fullName: "owner/project", owner: "owner",
      name: "project", defaultBranch: "main", groupType: "ACTIVE", isOwned: true,
      isStarred: false, starsCount: 0, forksCount: 0, openIssuesCount: 0,
    });
    const entries = [
      { number: 11, state: "open", merged_at: null },
      { number: 12, state: "closed", merged_at: null },
      { number: 13, state: "closed", merged_at: "2026-01-03T00:00:00Z" },
    ];
    const repo = {
      id: 5_532_300_580, name: "project", full_name: "owner/project",
      owner: { login: "owner" }, html_url: "https://github.com/owner/project",
    };
    const reviews = [{ id: 5_532_300_582, state: "CHANGES_REQUESTED", submitted_at: "2026-01-04T00:00:00Z", user: { login: "reviewer" }, body: "Fix this" }];
    const ctx = {
      userId: "user-1", login: "me", accountId: "account-1",
      octokit: {
        paginate: async (endpoint: (options: unknown) => Promise<{ data: unknown }>, options: unknown) => {
          const data = (await endpoint(options)).data as { items?: unknown[]; check_runs?: unknown[] } | unknown[];
          return Array.isArray(data) ? data : (data.items ?? data.check_runs ?? []);
        },
        search: { issuesAndPullRequests: async () => ({ data: { items: entries.map((pr) => ({ number: pr.number, repository_url: "https://api.github.com/repos/owner/project" })) } }) },
        repos: { get: async () => ({ data: repo }) },
        pulls: {
          get: async ({ pull_number }: { pull_number: number }) => {
            const item = entries.find((pr) => pr.number === pull_number)!;
            return { data: {
              id: 5_532_300_590 + pull_number, number: pull_number,
              title: `PR ${pull_number}`, body: null, html_url: `https://github.com/owner/project/pull/${pull_number}`,
              state: item.state, merged_at: item.merged_at,
              updated_at: "2026-01-04T00:00:00Z", created_at: "2026-01-01T00:00:00Z", closed_at: null,
              user: { login: "me" }, head: { ref: "feature", sha: "abc" }, base: { ref: "main" },
              requested_reviewers: [], review_comments: 1, draft: false, mergeable: true,
            } };
          },
          listReviews: async () => ({ data: reviews }),
        },
        checks: { listForRef: async () => ({ data: { total_count: 0, check_runs: [] } }) },
      },
    } as never;

    expect((await syncPullRequests(ctx)).pullRequestsSynced).toBe(3);
    expect((await syncPullRequests(ctx)).pullRequestsSynced).toBe(3);
    expect(dbState.pullRequests).toHaveLength(3);
    expect(dbState.pullRequests.map((pr) => pr.state)).toEqual(["open", "closed", "merged"]);
    expect(dbState.pullRequests[0].reviewStatus).toBe("CHANGES_REQUESTED");
    expect(dbState.pullRequests[0].githubPrId).toBe(BigInt("5532300601"));
    expect(dbState.reviews).toHaveLength(3);
    expect(dbState.reviews[0].githubReviewId).toBe(BigInt("5532300582"));
  });

  it("maps open, closed, and merged pull requests independently of closed state", () => {
    expect(normalizePullRequestState("open", null)).toBe("open");
    expect(normalizePullRequestState("closed", null)).toBe("closed");
    expect(normalizePullRequestState("closed", "2026-01-01T00:00:00Z")).toBe("merged");
  });

  it("derives review state from the latest meaningful review per reviewer", () => {
    expect(derivePullRequestReviewStatus([
      { author: "reviewer", state: "CHANGES_REQUESTED", submittedAt: "2026-01-01" },
      { author: "reviewer", state: "APPROVED", submittedAt: "2026-01-02" },
    ])).toBe("APPROVED");
    expect(derivePullRequestReviewStatus([
      { author: "reviewer", state: "CHANGES_REQUESTED", submittedAt: "2026-01-01" },
    ])).toBe("CHANGES_REQUESTED");
  });

  it("calculates dashboard stats from stored records and workspace deadlines", () => {
    const stats = calculateDashboardOverview(
      [{}, {}],
      [
        { isAssignedToUser: true, state: "open", personalStatus: "IN_PROGRESS" },
        { isAssignedToUser: false, state: "open", personalStatus: "ASSIGNED" },
        { isAssignedToUser: true, state: "closed", personalStatus: "COMPLETED" },
      ],
      [
        { state: "open", reviewStatus: "AWAITING_REVIEW" },
        { state: "open", reviewStatus: "CHANGES_REQUESTED" },
        { state: "merged", reviewStatus: "APPROVED" },
      ],
      [
        { deadline: new Date("2020-01-01"), personalStatus: "IN_PROGRESS" },
        { deadline: new Date("2020-01-01"), personalStatus: "COMPLETED" },
      ],
      new Date("2026-01-01").getTime(),
    );
    expect(stats).toEqual({
      totalRepositories: 2,
      assignedIssues: 2,
      openIssues: 1,
      issuesInProgress: 1,
      openPullRequests: 2,
      prsAwaitingReview: 1,
      prsRequiringChanges: 1,
      mergedPullRequests: 1,
      overdueTasks: 1,
    });
  });
});
