import { db } from "@/prisma/db";
import {
  getGitHubClientForUser,
  handleGitHubApiError,
  type GitHubClientContext,
} from "./client";
import { createNotificationSafe } from "@/lib/notifications/service";
import { githubIdToBigInt } from "@/lib/github/ids";
export { syncPublicForks } from "./open-source-sync";

export interface SyncSummary {
  repositoriesSynced: number;
  issuesSynced: number;
  pullRequestsSynced: number;
  notificationsCreated: number;
  errors: string[];
  durationMs?: number;
}

const SYNC_CONCURRENCY = Math.max(1, Number(process.env.GITHUB_SYNC_CONCURRENCY || 4));

async function getIncrementalCursor(ctx: GitHubClientContext, resource: "issues" | "pullRequests") {
  const model = (db.orm.public as unknown as { GitHubAccount?: { where: (c: Record<string, unknown>) => { first: () => Promise<{ syncStateJson?: string } | null> } } }).GitHubAccount;
  if (!model) return null;
  try {
    const account = await model.where({ id: ctx.accountId }).first();
    const state = JSON.parse(account?.syncStateJson || "{}") as Record<string, string>;
    return state[resource] || null;
  } catch { return null; }
}

async function setIncrementalCursor(ctx: GitHubClientContext, resource: "issues" | "pullRequests") {
  const model = (db.orm.public as unknown as { GitHubAccount?: { where: (c: Record<string, unknown>) => { first: () => Promise<{ syncStateJson?: string } | null>; update: (v: Record<string, unknown>) => Promise<unknown> } } }).GitHubAccount;
  if (!model) return;
  try {
    const account = await model.where({ id: ctx.accountId }).first();
    const state = JSON.parse(account?.syncStateJson || "{}") as Record<string, string>;
    await model.where({ id: ctx.accountId }).update({ syncStateJson: JSON.stringify({ ...state, [resource]: new Date().toISOString() }) });
  } catch { /* cursor persistence must not abort a successful sync */ }
}

async function mapBounded<T, R>(items: T[], worker: (item: T) => Promise<R>, limit = SYNC_CONCURRENCY): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  async function consume() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, consume));
  return results;
}

export function normalizePullRequestState(state: string, mergedAt?: string | null): string {
  return mergedAt ? "merged" : state;
}

export async function runSyncResources(syncers: {
  repositories: () => Promise<number>;
  issues: () => Promise<{ issuesSynced: number; notificationsCreated: number }>;
  pullRequests: () => Promise<{ pullRequestsSynced: number; notificationsCreated: number }>;
}) {
  const result = {
    repositoriesSynced: 0,
    issuesSynced: 0,
    pullRequestsSynced: 0,
    notificationsCreated: 0,
    errors: [] as string[],
  };
    const [repositories, issues, pullRequests] = await Promise.allSettled([
      syncers.repositories(), syncers.issues(), syncers.pullRequests(),
    ]);
    if (repositories.status === "fulfilled") result.repositoriesSynced = repositories.value;
    else result.errors.push(`Repositories: ${safeSyncError(repositories.reason)}`);
    if (issues.status === "fulfilled") {
      result.issuesSynced = issues.value.issuesSynced;
      result.notificationsCreated += issues.value.notificationsCreated;
    } else result.errors.push(`Assigned issues: ${safeSyncError(issues.reason)}`);
    if (pullRequests.status === "fulfilled") {
      result.pullRequestsSynced = pullRequests.value.pullRequestsSynced;
      result.notificationsCreated += pullRequests.value.notificationsCreated;
    } else result.errors.push(`Pull requests: ${safeSyncError(pullRequests.reason)}`);
    return result;
}

export function derivePullRequestReviewStatus(
  reviews: Array<{ state: string; submittedAt?: string | null; author?: string }>
): "AWAITING_REVIEW" | "CHANGES_REQUESTED" | "APPROVED" {
  if (!reviews.length) return "AWAITING_REVIEW";

  // Keep latest meaningful review per reviewer
  const latestByReviewer = new Map<string, string>();
  const sorted = [...reviews].sort((a, b) => {
    const tA = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
    const tB = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
    return tA - tB;
  });

  for (const r of sorted) {
    const key = r.author || "unknown";
    if (r.state === "APPROVED" || r.state === "CHANGES_REQUESTED") {
      latestByReviewer.set(key, r.state);
    }
  }

  const states = Array.from(latestByReviewer.values());
  if (states.includes("CHANGES_REQUESTED")) return "CHANGES_REQUESTED";
  if (states.includes("APPROVED")) return "APPROVED";
  return "AWAITING_REVIEW";
}

export function deriveCiStatus(
  checkRuns: Array<{ status?: string; conclusion?: string | null }>
): "PASSING" | "FAILING" | "PENDING" | "UNKNOWN" {
  if (!checkRuns.length) return "UNKNOWN";
  let hasPending = false;
  for (const run of checkRuns) {
    if (run.status !== "completed") {
      hasPending = true;
      continue;
    }
    if (
      run.conclusion &&
      ["failure", "timed_out", "action_required", "cancelled"].includes(
        run.conclusion
      )
    ) {
      return "FAILING";
    }
  }
  return hasPending ? "PENDING" : "PASSING";
}

async function upsertRepositoryFromGitHub(
  userId: string,
  repo: {
    id: number;
    name: string;
    full_name: string;
    owner?: { login?: string } | null;
    description?: string | null;
    html_url: string;
    default_branch?: string;
    private?: boolean;
    language?: string | null;
    stargazers_count?: number;
    forks_count?: number;
    open_issues_count?: number;
    fork?: boolean;
    visibility?: string | null;
    parent?: { full_name?: string; html_url?: string } | null;
    source?: { full_name?: string; html_url?: string } | null;
    updated_at?: string | null;
    archived?: boolean;
  },
  flags: { isOwned?: boolean; isStarred?: boolean } = {}
) {
  const owner = repo.owner?.login || repo.full_name.split("/")[0] || "unknown";
  const existing = await db.orm.public.Repository.where({
    userId,
    fullName: repo.full_name,
  }).first();

  const defaultGroup = repo.archived
    ? "ARCHIVED"
    : flags.isOwned
      ? "PERSONAL"
      : "ACTIVE";

  if (existing) {
    // GitHub's list endpoints already sort by update time. Keep stable metadata
    // in the database and only refresh it daily unless GitHub reports a newer
    // repository revision.
    if (existing.lastSyncedAt && Date.now() - new Date(existing.lastSyncedAt).getTime() < 24 * 60 * 60 * 1000 &&
      (!repo.updated_at || !existing.githubUpdatedAt || new Date(repo.updated_at).getTime() <= new Date(existing.githubUpdatedAt).getTime())) {
      return existing;
    }
    return db.orm.public.Repository.where({ id: existing.id }).update({
      githubRepoId: githubIdToBigInt(repo.id),
      owner,
      name: repo.name,
      description: repo.description ?? null,
      url: repo.html_url,
      defaultBranch: repo.default_branch || existing.defaultBranch || "main",
      isPrivate: Boolean(repo.private),
      language: repo.language ?? null,
      starsCount: repo.stargazers_count ?? existing.starsCount,
      forksCount: repo.forks_count ?? existing.forksCount,
      openIssuesCount: repo.open_issues_count ?? existing.openIssuesCount,
      isOwned: flags.isOwned ?? existing.isOwned,
      isStarred: flags.isStarred ?? existing.isStarred,
      isFork: Boolean(repo.fork),
      parentFullName: repo.parent?.full_name ?? existing.parentFullName ?? null,
      parentUrl: repo.parent?.html_url ?? existing.parentUrl ?? null,
      sourceFullName: repo.source?.full_name ?? existing.sourceFullName ?? null,
      sourceUrl: repo.source?.html_url ?? existing.sourceUrl ?? null,
      groupType: repo.archived ? "ARCHIVED" : existing.groupType,
      githubUpdatedAt: repo.updated_at ? new Date(repo.updated_at) : null,
      lastSyncedAt: new Date(),
    });
  }

  return db.orm.public.Repository.create({
    userId,
    githubRepoId: githubIdToBigInt(repo.id),
    owner,
    name: repo.name,
    fullName: repo.full_name,
    description: repo.description ?? null,
    url: repo.html_url,
    defaultBranch: repo.default_branch || "main",
    isPrivate: Boolean(repo.private),
    language: repo.language ?? null,
    starsCount: repo.stargazers_count ?? 0,
    forksCount: repo.forks_count ?? 0,
    openIssuesCount: repo.open_issues_count ?? 0,
    isOwned: Boolean(flags.isOwned),
    isStarred: Boolean(flags.isStarred),
    isFork: Boolean(repo.fork),
    parentFullName: repo.parent?.full_name ?? null,
    parentUrl: repo.parent?.html_url ?? null,
    sourceFullName: repo.source?.full_name ?? null,
    sourceUrl: repo.source?.html_url ?? null,
    isManual: false,
    groupType: defaultGroup,
    githubUpdatedAt: repo.updated_at ? new Date(repo.updated_at) : null,
    lastSyncedAt: new Date(),
  });
}

export async function syncRepositories(ctx: GitHubClientContext): Promise<number> {
  let count = 0;
  try {
    const [userRepos, starredRepos] = await Promise.all([
      ctx.octokit.paginate(ctx.octokit.repos.listForAuthenticatedUser, {
        per_page: 50,
        sort: "updated",
        affiliation: "owner,collaborator,organization_member",
      }),
      ctx.octokit.paginate(ctx.octokit.activity.listReposStarredByAuthenticatedUser, {
        per_page: 30,
        sort: "updated",
      }),
    ]);

    const allRepos = Array.from(new Map([...userRepos, ...starredRepos].map((repo) => [repo.full_name, repo])).values());
    count = userRepos.length + starredRepos.length;
    await mapBounded(allRepos, async (repo) => {
      await upsertRepositoryFromGitHub(ctx.userId, repo, {
        isStarred: starredRepos.some((starred) => starred.full_name === repo.full_name),
        isOwned: repo.owner?.login?.toLowerCase() === ctx.login.toLowerCase(),
      });
    });

    return count;
  } catch (error) {
    return handleGitHubApiError(ctx.accountId, error);
  }
}

export async function syncIssues(
  ctx: GitHubClientContext
): Promise<{ issuesSynced: number; notificationsCreated: number }> {
  let issuesSynced = 0;
  let notificationsCreated = 0;

  try {
    const endpoint = "GET /search/issues?q=is:issue+assignee:{authenticated-user}";
    const cursor = await getIncrementalCursor(ctx, "issues");
    const issues = await ctx.octokit.paginate(ctx.octokit.search.issuesAndPullRequests, {
      q: `is:issue assignee:${ctx.login}${cursor ? ` updated:>=${cursor.slice(0, 10)}` : ""}`,
      per_page: 100,
    });
    console.info("GitHub assigned issue response", {
      username: ctx.login,
      endpoint,
      issuesReceived: issues.length,
      pullRequestsExcluded: issues.filter((issue) => Boolean(issue.pull_request)).length,
    });

    const repositoryCache = new Map<string, Promise<Parameters<typeof upsertRepositoryFromGitHub>[1]>>();
    const synchronizedIssueKeys = new Set<string>();
    for (const ghIssue of issues) {
      if (ghIssue.pull_request) continue; // PRs are synced separately
      const repositoryUrl = ghIssue.repository_url;
      const match = repositoryUrl?.match(/\/repos\/([^/]+)\/([^/]+)$/);
      if (!match) {
        console.warn("Assigned GitHub issue omitted repository metadata", {
          username: ctx.login,
          issueNumber: ghIssue.number,
        });
        continue;
      }
      const [, owner, repoName] = match;
      let repoRequest = repositoryCache.get(repositoryUrl!);
      if (!repoRequest) {
        repoRequest = ctx.octokit.repos.get({ owner, repo: repoName }).then(({ data }) =>
          data as unknown as Parameters<typeof upsertRepositoryFromGitHub>[1]
        );
        repositoryCache.set(repositoryUrl!, repoRequest);
      }
      const repoData = await repoRequest;

      const repo = await upsertRepositoryFromGitHub(ctx.userId, repoData, {
        isOwned: repoData.owner?.login === ctx.login,
      });
      if (!repo) continue;
      synchronizedIssueKeys.add(`${repo.id}:${ghIssue.number}`);

      const existing = await db.orm.public.Issue.where({
        repositoryId: repo.id,
        number: ghIssue.number,
      }).first();

      const labels = (ghIssue.labels || []).map((l) =>
        typeof l === "string" ? l : l.name || ""
      );
      const assignees = (ghIssue.assignees || []).map((a) => a.login);
      // The search query filters by the authenticated account; some search result
      // payloads omit assignee details, so do not infer false from missing metadata.
      const isAssignedToUser = true;

      if (existing) {
        const wasOpen = existing.state === "open";
        const nowClosed = ghIssue.state === "closed";

        await db.orm.public.Issue.where({ id: existing.id }).update({
          githubIssueId: githubIdToBigInt(ghIssue.id),
          title: ghIssue.title,
          body: ghIssue.body ?? null,
          url: ghIssue.html_url,
          state: ghIssue.state,
          // GitHub state and personal workspace progress are independent.
          personalStatus: existing.personalStatus,
          labelsJson: JSON.stringify(labels),
          assigneesJson: JSON.stringify(assignees),
          creatorLogin: ghIssue.user?.login ?? null,
          milestoneTitle: ghIssue.milestone?.title ?? null,
          commentsCount: ghIssue.comments ?? 0,
          isAssignedToUser,
          githubUpdatedAt: new Date(ghIssue.updated_at),
          lastActivityAt: new Date(ghIssue.updated_at),
        });

        if (wasOpen && nowClosed) {
          const created = await createNotificationSafe({
            userId: ctx.userId,
            type: "ISSUE_CLOSED",
            title: `Issue #${ghIssue.number} closed`,
            message: `${repo.fullName}: ${ghIssue.title}`,
            linkUrl: ghIssue.html_url,
            entityType: "Issue",
            entityId: existing.id,
            dedupeKey: `issue-closed-${existing.id}`,
          });
          if (created) notificationsCreated += 1;
        }
      } else {
        const createdIssue = await db.orm.public.Issue.create({
          userId: ctx.userId,
          repositoryId: repo.id,
          githubIssueId: githubIdToBigInt(ghIssue.id),
          number: ghIssue.number,
          title: ghIssue.title,
          body: ghIssue.body ?? null,
          url: ghIssue.html_url,
          state: ghIssue.state,
          personalStatus: ghIssue.state === "closed" ? "COMPLETED" : "ASSIGNED",
          labelsJson: JSON.stringify(labels),
          assigneesJson: JSON.stringify(assignees),
          creatorLogin: ghIssue.user?.login ?? null,
          milestoneTitle: ghIssue.milestone?.title ?? null,
          commentsCount: ghIssue.comments ?? 0,
          isAssignedToUser,
          githubCreatedAt: new Date(ghIssue.created_at),
          githubUpdatedAt: new Date(ghIssue.updated_at),
          lastActivityAt: new Date(ghIssue.updated_at),
        });

        const created = await createNotificationSafe({
          userId: ctx.userId,
          type: "ISSUE_ASSIGNED",
          title: `New assigned issue #${ghIssue.number}`,
          message: `${repo.fullName}: ${ghIssue.title}`,
          linkUrl: ghIssue.html_url,
          entityType: "Issue",
          entityId: createdIssue.id,
          dedupeKey: `issue-assigned-${createdIssue.id}`,
        });
        if (created) notificationsCreated += 1;
      }

      issuesSynced += 1;
    }

    // Reconcile assignments only after every returned issue was processed. If an
    // API or database operation failed mid-sync, preserve the previous snapshot.
    const userIssues = await db.orm.public.Issue.where({ userId: ctx.userId }).all();
    for (const issue of userIssues) {
      if (issue.isAssignedToUser && !synchronizedIssueKeys.has(`${issue.repositoryId}:${issue.number}`)) {
        await db.orm.public.Issue.where({ id: issue.id }).update({ isAssignedToUser: false });
      }
    }
    const assignedInDatabase = userIssues.filter((issue) =>
      synchronizedIssueKeys.has(`${issue.repositoryId}:${issue.number}`)
    );
    console.info("GitHub assigned issue persistence", {
      username: ctx.login,
      endpoint,
      issuesReceived: issues.length,
      issuesPersisted: issuesSynced,
      assignedIssuesInDatabase: assignedInDatabase.length,
    });

    await setIncrementalCursor(ctx, "issues");
    return { issuesSynced, notificationsCreated };
  } catch (error) {
    return handleGitHubApiError(ctx.accountId, error);
  }
}

export async function syncPullRequests(
  ctx: GitHubClientContext
): Promise<{ pullRequestsSynced: number; notificationsCreated: number }> {
  let pullRequestsSynced = 0;
  let notificationsCreated = 0;

  try {
    const cursor = await getIncrementalCursor(ctx, "pullRequests");
    const searchItems = await ctx.octokit.paginate(ctx.octokit.search.issuesAndPullRequests, {
      q: `is:pr involves:${ctx.login}${cursor ? ` updated:>=${cursor.slice(0, 10)}` : ""}`,
      sort: "updated",
      order: "desc",
      per_page: 100,
    });

    for (const item of searchItems) {
      // repository_url: https://api.github.com/repos/owner/repo
      const parts = item.repository_url.split("/");
      const owner = parts[parts.length - 2];
      const repoName = parts[parts.length - 1];
      if (!owner || !repoName) continue;

      const { data: repoData } = await ctx.octokit.repos.get({
        owner,
        repo: repoName,
      });

      const repo = await upsertRepositoryFromGitHub(ctx.userId, repoData, {
        isOwned: repoData.owner?.login === ctx.login,
      });
      if (!repo) continue;

      const { data: pr } = await ctx.octokit.pulls.get({
        owner,
        repo: repoName,
        pull_number: item.number,
      });

      const [reviews, checkRuns] = await Promise.all([
        ctx.octokit.paginate(ctx.octokit.pulls.listReviews, {
          owner,
          repo: repoName,
          pull_number: item.number,
          per_page: 100,
        }),
        ctx.octokit
          .paginate(ctx.octokit.checks.listForRef, {
            owner,
            repo: repoName,
            ref: pr.head.sha,
            per_page: 100,
          })
          .catch(() => []),
      ]);

      const reviewStatus = derivePullRequestReviewStatus(
        reviews.map((r) => ({
          state: r.state,
          submittedAt: r.submitted_at,
          author: r.user?.login,
        }))
      );
      const ciStatus = deriveCiStatus(checkRuns);
      const prState = normalizePullRequestState(pr.state, pr.merged_at);
      const mergeStatus = pr.merged_at
        ? "MERGED"
        : pr.mergeable === true
          ? "MERGEABLE"
          : pr.mergeable === false
            ? "CONFLICTING"
            : "UNKNOWN";

      const existing = await db.orm.public.PullRequest.where({
        repositoryId: repo.id,
        number: pr.number,
      }).first();

      let prRecordId: string;
      if (existing) {
        await db.orm.public.PullRequest.where({ id: existing.id }).update({
          githubPrId: githubIdToBigInt(pr.id),
          title: pr.title,
          body: pr.body ?? null,
          url: pr.html_url,
          state: prState,
          reviewStatus,
          mergeStatus,
          ciStatus,
          isDraft: Boolean(pr.draft),
          requestedReviewersJson: JSON.stringify(
            (pr.requested_reviewers || []).map((r) => r.login)
          ),
          reviewCommentsCount: pr.review_comments ?? 0,
          mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
          closedAt: pr.closed_at ? new Date(pr.closed_at) : null,
          githubUpdatedAt: new Date(pr.updated_at),
          lastActivityAt: new Date(pr.updated_at),
        });
        prRecordId = existing.id;

        if (existing.reviewStatus !== reviewStatus && reviewStatus === "CHANGES_REQUESTED") {
          const created = await createNotificationSafe({
            userId: ctx.userId,
            type: "PR_CHANGES_REQUESTED",
            title: `Changes requested on PR #${pr.number}`,
            message: `${repo.fullName}: ${pr.title}`,
            linkUrl: pr.html_url,
            entityType: "PullRequest",
            entityId: existing.id,
            dedupeKey: `pr-changes-${existing.id}-${pr.updated_at}`,
          });
          if (created) notificationsCreated += 1;
        }

        if (existing.state !== "merged" && prState === "merged") {
          const created = await createNotificationSafe({
            userId: ctx.userId,
            type: "PR_MERGED",
            title: `PR #${pr.number} merged!`,
            message: `${repo.fullName}: ${pr.title}`,
            linkUrl: pr.html_url,
            entityType: "PullRequest",
            entityId: existing.id,
            dedupeKey: `pr-merged-${existing.id}`,
          });
          if (created) notificationsCreated += 1;
        }

        if (existing.ciStatus !== "FAILING" && ciStatus === "FAILING") {
          const created = await createNotificationSafe({
            userId: ctx.userId,
            type: "CI_FAILED",
            title: `CI failing on PR #${pr.number}`,
            message: `${repo.fullName}: ${pr.title}`,
            linkUrl: pr.html_url,
            entityType: "PullRequest",
            entityId: existing.id,
            dedupeKey: `pr-ci-fail-${existing.id}-${pr.head.sha}`,
          });
          if (created) notificationsCreated += 1;
        }
      } else {
        const createdPr = await db.orm.public.PullRequest.create({
          userId: ctx.userId,
          repositoryId: repo.id,
          githubPrId: githubIdToBigInt(pr.id),
          number: pr.number,
          title: pr.title,
          body: pr.body ?? null,
          url: pr.html_url,
          authorLogin: pr.user?.login || ctx.login,
          headBranch: pr.head.ref,
          baseBranch: pr.base.ref,
          state: prState,
          reviewStatus,
          mergeStatus,
          ciStatus,
          isDraft: Boolean(pr.draft),
          requestedReviewersJson: JSON.stringify(
            (pr.requested_reviewers || []).map((r) => r.login)
          ),
          reviewCommentsCount: pr.review_comments ?? 0,
          mergedAt: pr.merged_at ? new Date(pr.merged_at) : null,
          closedAt: pr.closed_at ? new Date(pr.closed_at) : null,
          githubCreatedAt: new Date(pr.created_at),
          githubUpdatedAt: new Date(pr.updated_at),
          lastActivityAt: new Date(pr.updated_at),
        });
        prRecordId = createdPr.id;
      }

      // Sync individual reviews
      for (const rev of reviews) {
        const existingRev = await db.orm.public.PullRequestReview.where({
          pullRequestId: prRecordId,
          githubReviewId: githubIdToBigInt(rev.id),
        }).first();
        if (!existingRev) {
          await db.orm.public.PullRequestReview.create({
            pullRequestId: prRecordId,
            githubReviewId: githubIdToBigInt(rev.id),
            reviewerLogin: rev.user?.login || "unknown",
            state: rev.state,
            body: rev.body ?? null,
            submittedAt: rev.submitted_at ? new Date(rev.submitted_at) : null,
          });
        }
      }

      pullRequestsSynced += 1;
    }

    await setIncrementalCursor(ctx, "pullRequests");
    return { pullRequestsSynced, notificationsCreated };
  } catch (error) {
    return handleGitHubApiError(ctx.accountId, error);
  }
}

export async function syncAllForUser(userId: string): Promise<SyncSummary> {
  const syncStartedAt = Date.now();
  const syncJob = await db.orm.public.SyncJob.create({
    userId,
    jobType: "FULL_SYNC",
    status: "RUNNING",
    startedAt: new Date(),
  });

  try {
    const ctx = await getGitHubClientForUser(userId);
    // Isolate each resource so one API failure does not discard other successful syncs.
    const result = await runSyncResources({
      repositories: () => syncRepositories(ctx),
      issues: () => syncIssues(ctx),
      pullRequests: () => syncPullRequests(ctx),
    });
    const { repositoriesSynced, issuesSynced, pullRequestsSynced, notificationsCreated, errors } = result;

    const total = repositoriesSynced + issuesSynced + pullRequestsSynced;

    await db.orm.public.SyncJob.where({ id: syncJob.id }).update({
      status: errors.length ? "PARTIAL_FAILURE" : "COMPLETED",
      itemsProcessed: total,
      errorMessage: errors.length ? errors.join("; ").slice(0, 1000) : null,
      finishedAt: new Date(),
    });

    await db.orm.public.ActivityLog.create({
      userId,
      actorLogin: ctx.login,
      source: "SYSTEM",
      eventType: "SYNC_COMPLETED",
      title: "GitHub synchronization completed",
      description: `Synced ${repositoriesSynced} repositories, ${issuesSynced} issues, and ${pullRequestsSynced} pull requests.${errors.length ? ` Some resources failed: ${errors.join("; ")}` : ""}`,
      occurredAt: new Date(),
    });

    return {
      repositoriesSynced,
      issuesSynced,
      pullRequestsSynced,
      notificationsCreated,
      errors,
      durationMs: Date.now() - syncStartedAt,
    };
  } catch (error) {
    await db.orm.public.SyncJob.where({ id: syncJob.id }).update({
      status: "FAILED",
      errorMessage: safeSyncError(error),
      finishedAt: new Date(),
    });
    throw error;
  }
}

function safeSyncError(error: unknown): string {
  const rawMessage = error instanceof Error ? error.message.trim() : "";
  const status = typeof error === "object" && error !== null && "status" in error
    ? (error as { status?: unknown }).status
    : undefined;
  const message = rawMessage || (typeof status === "number"
    ? `GitHub API request failed (HTTP ${status})`
    : "Unknown GitHub sync error");
  const body = typeof error === "object" && error !== null && "response" in error
    ? (error as { response?: { data?: unknown } }).response?.data
    : undefined;
  const safeBodyText = body === undefined ? "" : JSON.stringify(body, (key, value: unknown) =>
    /token|authorization|secret|password/i.test(key) ? "[redacted]" : value
  );
  const safeBody = body === undefined ? "" : `; response: ${safeBodyText.replace(/(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)/g, "[redacted]").slice(0, 500)}`;
  return `${message.replace(/(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)/g, "[redacted]")}${safeBody}`.slice(0, 750);
}
