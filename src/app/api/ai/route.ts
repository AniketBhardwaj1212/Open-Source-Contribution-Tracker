import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import {
  analyzeIssue,
  computeNextActionRecommendations,
  generateAssistantReply,
} from "@/lib/ai/service";
import { checkRateLimit } from "@/lib/rate-limit";

const aiRequestSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("analyze_issue"),
    issueId: z.string().min(1),
  }),
  z.object({
    mode: z.literal("next_actions"),
  }),
  z.object({
    mode: z.literal("weekly_summary"),
  }),
  z.object({
    mode: z.literal("chat"),
    prompt: z.string().min(1),
    conversationId: z.string().optional(),
  }),
]);

export async function GET() {
  try {
    const session = await requireSession();
    const conversations = await db.orm.public.AIConversation.where({
      userId: session.userId,
    }).all();

    conversations.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );

    const enriched = await Promise.all(
      conversations.slice(0, 10).map(async (conv) => {
        const messages = await db.orm.public.AIMessage.where({
          conversationId: conv.id,
        }).all();
        messages.sort(
          (a, b) =>
            new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        return { ...conv, messages };
      })
    );

    return NextResponse.json({ conversations: enriched });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load AI history" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const rl = checkRateLimit(`ai:${session.userId}`, 25, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });
    }

    const json = await request.json();
    const parsed = aiRequestSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid AI request" }, { status: 400 });
    }

    if (parsed.data.mode === "analyze_issue") {
      const issue = await db.orm.public.Issue.where({
        id: parsed.data.issueId,
        userId: session.userId,
      }).first();
      if (!issue) {
        return NextResponse.json({ error: "Issue not found" }, { status: 404 });
      }
      const repo = await db.orm.public.Repository.where({
        id: issue.repositoryId,
      }).first();
      const labels = JSON.parse(issue.labelsJson || "[]") as string[];
      const analysis = await analyzeIssue({
        repoFullName: repo?.fullName || "unknown/repo",
        number: issue.number,
        title: issue.title,
        body: issue.body,
        labels,
      });
      return NextResponse.json({ analysis });
    }

    const [repos, issues, prs, contributions] = await Promise.all([
      db.orm.public.Repository.where({ userId: session.userId }).all(),
      db.orm.public.Issue.where({ userId: session.userId }).all(),
      db.orm.public.PullRequest.where({ userId: session.userId }).all(),
      db.orm.public.Contribution.where({ userId: session.userId }).all(),
    ]);
    const repoMap = new Map(repos.map((r) => [r.id, r.fullName]));

    if (parsed.data.mode === "next_actions") {
      const recommendations = computeNextActionRecommendations({
        issues: issues.map((i) => ({
          ...i,
          repoFullName: repoMap.get(i.repositoryId) || "unknown/repo",
        })),
        pullRequests: prs.map((p) => ({
          ...p,
          repoFullName: repoMap.get(p.repositoryId) || "unknown/repo",
        })),
      });
      return NextResponse.json({ recommendations });
    }

    if (parsed.data.mode === "weekly_summary") {
      const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const recentPrs = prs.filter(
        (p) => new Date(p.updatedAt).getTime() >= sevenDaysAgo
      );
      const mergedThisWeek = recentPrs.filter((p) => p.state === "merged").length;
      const openPrs = prs.filter((p) => p.state === "open").length;
      const openIssues = issues.filter((i) => i.state === "open").length;
      const completedContributions = contributions.filter(
        (c) => c.personalStatus === "COMPLETED"
      ).length;

      return NextResponse.json({
        summary: {
          periodStart: new Date(sevenDaysAgo).toISOString(),
          periodEnd: new Date().toISOString(),
          repositoriesTracked: repos.length,
          openIssues,
          openPrs,
          mergedThisWeek,
          completedContributions,
          pendingContributions: contributions.filter(
            (c) => c.personalStatus !== "COMPLETED" && c.personalStatus !== "CANCELLED"
          ).length,
          recommendations: computeNextActionRecommendations({
            issues: issues.map((i) => ({
              ...i,
              repoFullName: repoMap.get(i.repositoryId) || "unknown/repo",
            })),
            pullRequests: prs.map((p) => ({
              ...p,
              repoFullName: repoMap.get(p.repositoryId) || "unknown/repo",
            })),
          }),
        },
      });
    }

    // Chat mode
    const contextSummary = [
      `Tracked Repositories: ${repos.length}`,
      `Open Assigned Issues: ${issues.filter((i) => i.state === "open").length}`,
      `Open PRs: ${prs.filter((p) => p.state === "open").length}`,
      `PRs with Changes Requested: ${prs.filter((p) => p.reviewStatus === "CHANGES_REQUESTED").length}`,
      `PRs Failing CI: ${prs.filter((p) => p.ciStatus === "FAILING").length}`,
      `Active Contributions: ${contributions.filter((c) => c.personalStatus !== "COMPLETED").length}`,
    ].join("\n");

    let conversation = parsed.data.conversationId
      ? await db.orm.public.AIConversation.where({
          id: parsed.data.conversationId,
          userId: session.userId,
        }).first()
      : null;

    if (!conversation) {
      conversation = await db.orm.public.AIConversation.create({
        userId: session.userId,
        title: parsed.data.prompt.slice(0, 60),
        contextType: "GENERAL",
      });
    }

    await db.orm.public.AIMessage.create({
      conversationId: conversation.id,
      role: "user",
      content: parsed.data.prompt,
    });

    const { reply, source } = await generateAssistantReply({
      prompt: parsed.data.prompt,
      contextSummary,
    });

    await db.orm.public.AIMessage.create({
      conversationId: conversation.id,
      role: "assistant",
      content: reply,
      metadataJson: JSON.stringify({ source }),
    });

    return NextResponse.json({
      conversationId: conversation.id,
      reply,
      source,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "AI assistant error" }, { status: 500 });
  }
}
