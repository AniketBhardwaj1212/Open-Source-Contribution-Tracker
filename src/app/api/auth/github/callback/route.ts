import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import { db } from "@/prisma/db";
import { encryptToken } from "@/lib/crypto";
import { githubIdToBigInt } from "@/lib/github/ids";
import { getEnv, getGitHubCallbackUrl, isGitHubOAuthConfigured } from "@/lib/env";
import { getSession, OAUTH_ACCESS_MODE_COOKIE_NAME, OAUTH_STATE_COOKIE_NAME, setSessionCookie } from "@/lib/session";

function oauthFailure(error: unknown): string {
  if (error instanceof Error) return error.message.replace(/(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)/g, "[redacted]").slice(0, 300);
  if (typeof error === "object" && error !== null && "status" in error) return `HTTP ${(error as { status?: number }).status || "unknown"}`;
  return "Unknown OAuth callback failure";
}

export function oauthErrorCode(error: unknown): string {
  const message = oauthFailure(error).toLowerCase();
  if (message.includes("column") || message.includes("relation") || message.includes("schema") || message.includes("does not exist")) return "oauth_database_schema_error";
  if (message.includes("token exchange") || message.includes("bad_verification_code")) return "github_token_exchange_error";
  if (message.includes("invalid client") || message.includes("bad credentials")) return "github_oauth_config_error";
  if (message.includes("client") && message.includes("redirect")) return "oauth_callback_mismatch";
  if (message.includes("database") || message.includes("prisma") || message.includes("postgres")) return "oauth_database_error";
  if (message.includes("401")) return "github_api_error";
  return "oauth_callback_error";
}

export async function GET(request: Request) {
  const env = getEnv();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  if (!isGitHubOAuthConfigured()) {
    return NextResponse.redirect(`${appUrl}/settings?error=github_not_configured`);
  }

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  const cookieStore = await cookies();
  const expectedState = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const accessMode = cookieStore.get(OAUTH_ACCESS_MODE_COOKIE_NAME)?.value === "public" ? "public" : "full";
  cookieStore.delete(OAUTH_STATE_COOKIE_NAME);
  cookieStore.delete(OAUTH_ACCESS_MODE_COOKIE_NAME);

  if (!code || !state || !expectedState || state !== expectedState) {
    return NextResponse.redirect(`${appUrl}/settings?error=invalid_oauth_state`);
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: getGitHubCallbackUrl(),
      }),
    });

    if (!tokenRes.ok) {
      throw Object.assign(new Error("GitHub token exchange failed"), { status: tokenRes.status });
    }

    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      refresh_token_expires_in?: number;
      scope?: string;
      token_type?: string;
      error?: string;
    };

    if (!tokenData.access_token) throw new Error(`GitHub token exchange rejected: ${tokenData.error || "missing access token"}`);

    const octokit = new Octokit({ auth: tokenData.access_token });
    const { data: ghUser } = await octokit.users.getAuthenticated();

    const existingSession = await getSession();
    let user = existingSession
      ? await db.orm.public.User.where({ id: existingSession.userId }).first()
      : await db.orm.public.User.where({ username: ghUser.login }).first();
    if (!user) {
      user = await db.orm.public.User.create({
        username: ghUser.login,
        email: ghUser.email ?? null,
        name: ghUser.name ?? ghUser.login,
        avatarUrl: ghUser.avatar_url ?? null,
        role: "USER",
      });
    } else {
      const updatedUser = await db.orm.public.User.where({ id: user.id }).update({
        name: ghUser.name ?? user.name,
        avatarUrl: ghUser.avatar_url ?? user.avatarUrl,
        email: ghUser.email ?? user.email,
      });
      if (updatedUser) user = updatedUser;
    }

    const existingAccount = await db.orm.public.GitHubAccount.where({
      githubUserId: githubIdToBigInt(ghUser.id),
    }).first();

    const encryptedToken = encryptToken(tokenData.access_token);
    const encryptedRefresh = tokenData.refresh_token
      ? encryptToken(tokenData.refresh_token)
      : null;
    const tokenExpiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : null;
    const refreshExpiresAt = tokenData.refresh_token_expires_in
      ? new Date(Date.now() + tokenData.refresh_token_expires_in * 1000)
      : null;

    if (existingAccount) {
      await db.orm.public.GitHubAccount.where({ id: existingAccount.id }).update({
        userId: user.id,
        login: ghUser.login,
        name: ghUser.name ?? null,
        email: ghUser.email ?? null,
        avatarUrl: ghUser.avatar_url ?? null,
        encryptedToken,
        encryptedRefresh,
        tokenExpiresAt,
        refreshExpiresAt,
        scopes: tokenData.scope ?? (accessMode === "public" ? "read:user user:email public_repo" : "read:user user:email repo"),
        isConnected: true,
        revokedAt: null,
        lastValidatedAt: new Date(),
      });
    } else {
      await db.orm.public.GitHubAccount.create({
        userId: user.id,
        githubUserId: githubIdToBigInt(ghUser.id),
        login: ghUser.login,
        name: ghUser.name ?? null,
        email: ghUser.email ?? null,
        avatarUrl: ghUser.avatar_url ?? null,
        encryptedToken,
        encryptedRefresh,
        tokenExpiresAt,
        refreshExpiresAt,
        scopes: tokenData.scope ?? (accessMode === "public" ? "read:user user:email public_repo" : "read:user user:email repo"),
        tokenType: tokenData.token_type ?? "oauth",
        isConnected: true,
        lastValidatedAt: new Date(),
      });
    }

    // Seed default automations if not present
    const defaultAutomations = [
      { name: "Periodic GitHub Sync", type: "GITHUB_SYNC", cronExpression: "*/15 * * * *" },
      { name: "Inactive Contribution Detector", type: "STALE_DETECTOR", cronExpression: "0 */6 * * *" },
      { name: "Weekly Summary Generator", type: "WEEKLY_SUMMARY", cronExpression: "0 9 * * 1" },
    ];
    for (const auto of defaultAutomations) {
      const exists = await db.orm.public.Automation.where({
        userId: user.id,
        type: auto.type,
      }).first();
      if (!exists) {
        await db.orm.public.Automation.create({
          userId: user.id,
          name: auto.name,
          type: auto.type,
          enabled: true,
          cronExpression: auto.cronExpression,
        });
      }
    }

    await setSessionCookie({
      userId: user.id,
      username: user.username,
      role: user.role,
    });

    return NextResponse.redirect(`${appUrl}/settings?connected=1`);
  } catch (err) {
    console.error("GitHub OAuth callback error:", { code: oauthErrorCode(err), reason: oauthFailure(err) });
    return NextResponse.redirect(`${appUrl}/settings?error=${oauthErrorCode(err)}`);
  }
}
