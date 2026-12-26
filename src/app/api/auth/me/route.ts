import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { getSession } from "@/lib/session";
import { isGitHubOAuthConfigured, isAIConfigured } from "@/lib/env";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      githubAccount: null,
      capabilities: {
        githubOAuthConfigured: isGitHubOAuthConfigured(),
        aiConfigured: isAIConfigured(),
      },
    });
  }

  try {
    const user = await db.orm.public.User.where({ id: session.userId }).first();
    const ghAccount = await db.orm.public.GitHubAccount.where({
      userId: session.userId,
    }).first();

    return NextResponse.json({
      authenticated: Boolean(user),
      user: user
        ? {
            id: user.id,
            username: user.username,
            name: user.name,
            email: user.email,
            avatarUrl: user.avatarUrl,
            emailNotifications: user.emailNotifications,
            notifyEmail: user.notifyEmail,
            inactiveDaysThreshold: user.inactiveDaysThreshold,
          }
        : null,
      githubAccount: ghAccount
        ? {
            login: ghAccount.login,
            avatarUrl: ghAccount.avatarUrl,
            scopes: ghAccount.scopes,
            isConnected: ghAccount.isConnected,
            revokedAt: ghAccount.revokedAt,
            lastValidatedAt: ghAccount.lastValidatedAt,
          }
        : null,
      capabilities: {
        githubOAuthConfigured: isGitHubOAuthConfigured(),
        aiConfigured: isAIConfigured(),
      },
    });
  } catch (err) {
    console.error("Error loading /api/auth/me:", err);
    return NextResponse.json({ error: "Failed to load user profile" }, { status: 500 });
  }
}
