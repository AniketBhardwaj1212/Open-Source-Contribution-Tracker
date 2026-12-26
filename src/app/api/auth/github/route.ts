import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getEnv, getGitHubCallbackUrl, isGitHubOAuthConfigured } from "@/lib/env";
import { OAUTH_ACCESS_MODE_COOKIE_NAME, OAUTH_STATE_COOKIE_NAME } from "@/lib/session";

export async function GET(request: Request) {
  if (!isGitHubOAuthConfigured()) {
    return NextResponse.json(
      {
        error: "GitHub OAuth is not configured",
        message:
          "Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET in your .env file to connect GitHub.",
      },
      { status: 503 }
    );
  }

  const env = getEnv();
  const url = new URL(request.url);
  const accessMode = url.searchParams.get("access") === "public" ? "public" : "full";
  const scope =
    accessMode === "public" ? "read:user user:email public_repo" : "read:user user:email repo";

  const state = crypto.randomBytes(24).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set(OAUTH_STATE_COOKIE_NAME, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  cookieStore.set(OAUTH_ACCESS_MODE_COOKIE_NAME, accessMode, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });

  const redirectUri = getGitHubCallbackUrl();
  const githubAuthUrl = new URL("https://github.com/login/oauth/authorize");
  githubAuthUrl.searchParams.set("client_id", env.GITHUB_CLIENT_ID);
  githubAuthUrl.searchParams.set("redirect_uri", redirectUri);
  githubAuthUrl.searchParams.set("scope", scope);
  githubAuthUrl.searchParams.set("state", state);

  return NextResponse.redirect(githubAuthUrl.toString());
}
