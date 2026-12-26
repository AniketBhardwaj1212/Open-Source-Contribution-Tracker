import { Octokit } from "@octokit/rest";
import { graphql } from "@octokit/graphql";
import { db } from "@/prisma/db";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { getEnv } from "@/lib/env";

export class GitHubAuthError extends Error {
  status = 401;
  constructor(message = "GitHub authorization missing or revoked") {
    super(message);
    this.name = "GitHubAuthError";
  }
}

export interface GitHubClientContext {
  octokit: Octokit;
  graphqlWithAuth: typeof graphql;
  accountId: string;
  login: string;
  userId: string;
}

/**
 * Refreshes an expiring GitHub App user-to-server token if a refresh token is present.
 */
async function refreshGitHubTokenIfNeeded(account: {
  id: string;
  encryptedToken: string;
  encryptedRefresh: string | null;
  tokenExpiresAt: Date | null;
}): Promise<string> {
  const token = decryptToken(account.encryptedToken);

  if (
    account.tokenExpiresAt &&
    account.encryptedRefresh &&
    account.tokenExpiresAt.getTime() - Date.now() < 5 * 60 * 1000
  ) {
    const env = getEnv();
    if (!env.GITHUB_CLIENT_ID || !env.GITHUB_CLIENT_SECRET) {
      return token;
    }

    const refreshToken = decryptToken(account.encryptedRefresh);
    const res = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (res.ok) {
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        refresh_token_expires_in?: number;
      };
      if (data.access_token) {
        const nextExpires = data.expires_in
          ? new Date(Date.now() + data.expires_in * 1000)
          : null;
        const nextRefreshExpires = data.refresh_token_expires_in
          ? new Date(Date.now() + data.refresh_token_expires_in * 1000)
          : null;

        await db.orm.public.GitHubAccount.where({ id: account.id }).update({
          encryptedToken: encryptToken(data.access_token),
          encryptedRefresh: data.refresh_token
            ? encryptToken(data.refresh_token)
            : account.encryptedRefresh,
          tokenExpiresAt: nextExpires,
          refreshExpiresAt: nextRefreshExpires,
          lastValidatedAt: new Date(),
        });
        return data.access_token;
      }
    }
  }

  return token;
}

/**
 * Returns an authenticated Octokit + GraphQL client for a user's connected GitHub account.
 */
export async function getGitHubClientForUser(
  userId: string
): Promise<GitHubClientContext> {
  const account = await db.orm.public.GitHubAccount.where({
    userId,
    isConnected: true,
  }).first();

  if (!account) {
    throw new GitHubAuthError("No connected GitHub account found.");
  }

  const accessToken = await refreshGitHubTokenIfNeeded(account);

  const octokit = new Octokit({
    auth: accessToken,
    userAgent: "ContribFlow/1.0",
  });

  const graphqlWithAuth = graphql.defaults({
    headers: {
      authorization: `token ${accessToken}`,
    },
  });

  let authenticatedUser: Awaited<ReturnType<typeof octokit.users.getAuthenticated>>["data"];
  try {
    ({ data: authenticatedUser } = await octokit.users.getAuthenticated());
  } catch (error) {
    return handleGitHubApiError(account.id, error);
  }
  const login = authenticatedUser.login;
  if (login !== account.login) {
    await db.orm.public.GitHubAccount.where({ id: account.id }).update({
      login,
      lastValidatedAt: new Date(),
    });
  }
  console.info("GitHub account authenticated", { username: login });

  return {
    octokit,
    graphqlWithAuth,
    accountId: account.id,
    login,
    userId,
  };
}

/**
 * Marks a GitHub account as revoked when GitHub returns 401 Unauthorized.
 */
export async function handleGitHubApiError(
  accountId: string,
  error: unknown
): Promise<never> {
  const status =
    typeof error === "object" && error !== null && "status" in error
      ? (error as { status?: number }).status
      : undefined;

  if (status === 401) {
    await db.orm.public.GitHubAccount.where({ id: accountId }).update({
      isConnected: false,
      revokedAt: new Date(),
    });
    throw new GitHubAuthError(
      "GitHub token was revoked or expired. Please reconnect your GitHub account."
    );
  }

  throw error;
}
