import { NextResponse } from "next/server";
import { isAIConfigured, isGitHubOAuthConfigured } from "@/lib/env";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "ContribFlow",
    timestamp: new Date().toISOString(),
    integrations: {
      githubOAuthConfigured: isGitHubOAuthConfigured(),
      aiConfigured: isAIConfigured(),
    },
  });
}
