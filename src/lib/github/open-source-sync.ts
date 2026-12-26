import { db } from "@/prisma/db";
import { githubIdToBigInt } from "@/lib/github/ids";
import { isPublicOwnedFork } from "@/lib/open-source/explorer";
import { handleGitHubApiError, type GitHubClientContext } from "./client";

export interface PublicForkSyncSummary {
  repositoriesReceived: number;
  publicOwnedForks: number;
  repositoriesSynced: number;
  errors: string[];
}

type GitHubRepository = {
  id: number;
  name: string;
  full_name: string;
  owner: { login: string };
  description?: string | null;
  html_url: string;
  default_branch?: string;
  private: boolean;
  visibility?: string | null;
  language?: string | null;
  stargazers_count?: number;
  forks_count?: number;
  open_issues_count?: number;
  fork: boolean;
  parent?: { full_name?: string; html_url?: string } | null;
  source?: { full_name?: string; html_url?: string } | null;
  updated_at?: string | null;
  archived?: boolean;
};

async function persistRepository(userId: string, repo: GitHubRepository, isOwned: boolean) {
  const existing = await db.orm.public.Repository.where({ userId, fullName: repo.full_name }).first();
  const values = {
    githubRepoId: githubIdToBigInt(repo.id),
    owner: repo.owner.login,
    name: repo.name,
    description: repo.description ?? null,
    url: repo.html_url,
    defaultBranch: repo.default_branch || existing?.defaultBranch || "main",
    isPrivate: repo.private,
    language: repo.language ?? null,
    starsCount: repo.stargazers_count ?? existing?.starsCount ?? 0,
    forksCount: repo.forks_count ?? existing?.forksCount ?? 0,
    openIssuesCount: repo.open_issues_count ?? existing?.openIssuesCount ?? 0,
    isOwned,
    isFork: repo.fork,
    parentFullName: repo.parent?.full_name ?? existing?.parentFullName ?? null,
    parentUrl: repo.parent?.html_url ?? existing?.parentUrl ?? null,
    sourceFullName: repo.source?.full_name ?? existing?.sourceFullName ?? null,
    sourceUrl: repo.source?.html_url ?? existing?.sourceUrl ?? null,
    groupType: repo.archived ? "ARCHIVED" : existing?.groupType ?? (isOwned ? "PERSONAL" : "ACTIVE"),
    githubUpdatedAt: repo.updated_at ? new Date(repo.updated_at) : null,
    lastSyncedAt: new Date(),
  };

  if (existing) return db.orm.public.Repository.where({ id: existing.id }).update(values);
  return db.orm.public.Repository.create({
    userId,
    ...values,
    fullName: repo.full_name,
    isStarred: false,
    isManual: false,
  });
}

export async function syncPublicForks(ctx: GitHubClientContext): Promise<PublicForkSyncSummary> {
  const fetchRepositories = () => ctx.octokit.paginate(ctx.octokit.repos.listForAuthenticatedUser, {
    visibility: "public",
    affiliation: "owner",
    sort: "updated",
    per_page: 100,
  });

  let repositories: Awaited<ReturnType<typeof fetchRepositories>>;
  try {
    repositories = await fetchRepositories();
  } catch (error) {
    return handleGitHubApiError(ctx.accountId, error);
  }

  const forks = repositories.filter((repo) => isPublicOwnedFork(repo, ctx.login));
  const errors: string[] = [];
  let repositoriesSynced = 0;

  // Persist only after the complete paginated list succeeds, so transient API failures
  // cannot make previously stored forks disappear.
  for (const repo of repositories) {
    try {
      let details = repo as unknown as GitHubRepository;
      if (repo.fork && (!details.parent || !details.source)) {
        const response = await ctx.octokit.repos.get({ owner: repo.owner.login, repo: repo.name });
        details = response.data as unknown as GitHubRepository;
      }
      await persistRepository(ctx.userId, details, details.owner.login.toLowerCase() === ctx.login.toLowerCase());
      repositoriesSynced += 1;
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error
        ? (error as { status?: number }).status
        : undefined;
      if (status === 401) return handleGitHubApiError(ctx.accountId, error);
      const message = error instanceof Error ? error.message : "Repository persistence failed";
      errors.push(`${repo.full_name}: ${message.slice(0, 180)}`);
    }
  }

  const receivedNames = new Set(repositories.map((repo) => repo.full_name.toLowerCase()));
  const storedRepositories = await db.orm.public.Repository.where({ userId: ctx.userId }).all();
  for (const stored of storedRepositories) {
    if (stored.isOwned && stored.isFork && stored.fullName && !receivedNames.has(stored.fullName.toLowerCase()) && !stored.isPrivate) {
      await db.orm.public.Repository.where({ id: stored.id }).update({ isPrivate: true });
    }
  }

  console.info("GitHub public fork sync", {
    username: ctx.login,
    endpoints: ["GET /user/repos?visibility=public&affiliation=owner", "GET /repos/{owner}/{repo} for missing upstream metadata"],
    repositoriesReceived: repositories.length,
    publicOwnedForks: forks.length,
    repositoriesSynced,
    failures: errors.length,
  });
  return { repositoriesReceived: repositories.length, publicOwnedForks: forks.length, repositoriesSynced, errors };
}
