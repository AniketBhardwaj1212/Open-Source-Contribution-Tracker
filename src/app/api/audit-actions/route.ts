import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { getGitHubClientForUser } from "@/lib/github/client";

const createActionSchema = z.object({
  actionType: z.enum([
    "CREATE_COMMENT",
    "CLOSE_ISSUE",
    "MERGE_PR",
    "CREATE_ISSUE",
  ]),
  targetRepo: z.string().regex(/^[^/]+\/[^/]+$/),
  targetType: z.enum(["ISSUE", "PULL_REQUEST", "REPOSITORY"]),
  targetNumber: z.number().int().positive().optional(),
  payload: z.record(z.string(), z.unknown()),
});

const decideActionSchema = z.object({
  id: z.string().min(1),
  decision: z.enum(["APPROVE_AND_EXECUTE", "REJECT"]),
});

export async function GET() {
  try {
    const session = await requireSession();
    const logs = await db.orm.public.AuditLog.where({
      userId: session.userId,
    }).all();
    logs.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return NextResponse.json({ auditLogs: logs });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load audit logs" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = createActionSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action request" }, { status: 400 });
    }

    const log = await db.orm.public.AuditLog.create({
      userId: session.userId,
      actionType: parsed.data.actionType,
      targetRepo: parsed.data.targetRepo,
      targetType: parsed.data.targetType,
      targetNumber: parsed.data.targetNumber ?? null,
      payloadJson: JSON.stringify(parsed.data.payload),
      status: "PENDING_APPROVAL",
    });

    return NextResponse.json({ auditLog: log }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to queue action" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = decideActionSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid approval payload" }, { status: 400 });
    }

    const log = await db.orm.public.AuditLog.where({
      id: parsed.data.id,
      userId: session.userId,
    }).first();
    if (!log) {
      return NextResponse.json({ error: "Audit action not found" }, { status: 404 });
    }
    if (log.status !== "PENDING_APPROVAL") {
      return NextResponse.json(
        { error: "Action has already been decided" },
        { status: 409 }
      );
    }

    if (parsed.data.decision === "REJECT") {
      const rejected = await db.orm.public.AuditLog.where({ id: log.id }).update({
        status: "REJECTED",
      });
      return NextResponse.json({ auditLog: rejected });
    }

    const [owner, repo] = log.targetRepo.split("/");
    const payload = JSON.parse(log.payloadJson || "{}") as Record<string, unknown>;

    try {
      const ctx = await getGitHubClientForUser(session.userId);
      if (log.actionType === "CREATE_COMMENT" && log.targetNumber) {
        await ctx.octokit.issues.createComment({
          owner,
          repo,
          issue_number: log.targetNumber,
          body: String(payload.body || ""),
        });
      } else if (log.actionType === "CLOSE_ISSUE" && log.targetNumber) {
        await ctx.octokit.issues.update({
          owner,
          repo,
          issue_number: log.targetNumber,
          state: "closed",
        });
      } else if (log.actionType === "MERGE_PR" && log.targetNumber) {
        await ctx.octokit.pulls.merge({
          owner,
          repo,
          pull_number: log.targetNumber,
          merge_method:
            (payload.mergeMethod as "merge" | "squash" | "rebase") || "squash",
        });
      } else if (log.actionType === "CREATE_ISSUE") {
        await ctx.octokit.issues.create({
          owner,
          repo,
          title: String(payload.title || "New Issue"),
          body: payload.body ? String(payload.body) : undefined,
        });
      }

      const executed = await db.orm.public.AuditLog.where({ id: log.id }).update({
        status: "EXECUTED",
        approvedAt: new Date(),
        executedAt: new Date(),
      });
      return NextResponse.json({ auditLog: executed });
    } catch (execErr) {
      const failed = await db.orm.public.AuditLog.where({ id: log.id }).update({
        status: "FAILED",
        approvedAt: new Date(),
        errorMessage:
          execErr instanceof Error ? execErr.message : "GitHub execution failed",
      });
      return NextResponse.json(
        { error: "Execution failed", auditLog: failed },
        { status: 502 }
      );
    }
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to process approval" }, { status: 500 });
  }
}
