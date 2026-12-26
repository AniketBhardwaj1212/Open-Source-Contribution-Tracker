import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { safeJson } from "@/lib/api/json";

const DEFAULT_CHECKLIST = [
  "Understand the existing implementation",
  "Identify the root cause",
  "Implement the fix",
  "Add regression tests",
  "Review the diff",
  "Create a pull request",
  "Respond to review comments",
  "Confirm successful merge",
];

const createContributionSchema = z.object({
  repositoryId: z.string().min(1),
  issueId: z.string().optional(),
  pullRequestId: z.string().optional(),
  title: z.string().min(2),
  personalStatus: z
    .enum([
      "BACKLOG",
      "ASSIGNED",
      "IN_PROGRESS",
      "BLOCKED",
      "READY_FOR_REVIEW",
      "COMPLETED",
      "CANCELLED",
    ])
    .default("ASSIGNED"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  category: z.string().default("BUG_FIX"),
  deadline: z.string().optional(),
  notes: z.string().optional(),
  programName: z.string().optional(),
  tasks: z.array(z.string().min(1)).optional(),
});

const patchContributionSchema = z.object({
  id: z.string().min(1),
  personalStatus: z
    .enum([
      "BACKLOG",
      "ASSIGNED",
      "IN_PROGRESS",
      "BLOCKED",
      "READY_FOR_REVIEW",
      "COMPLETED",
      "CANCELLED",
    ])
    .optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  notes: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  timeInvestedMinutes: z.number().int().min(0).optional(),
  toggleTaskId: z.string().optional(),
  addTaskTitle: z.string().min(1).optional(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const [contributions, repos, issues, prs] = await Promise.all([
      db.orm.public.Contribution.where({ userId: session.userId }).all(),
      db.orm.public.Repository.where({ userId: session.userId }).all(),
      db.orm.public.Issue.where({ userId: session.userId }).all(),
      db.orm.public.PullRequest.where({ userId: session.userId }).all(),
    ]);

    const repoMap = new Map(repos.map((r) => [r.id, r]));
    const issueMap = new Map(issues.map((i) => [i.id, i]));
    const prMap = new Map(prs.map((p) => [p.id, p]));

    const enriched = await Promise.all(
      contributions.map(async (c) => {
        const tasks = await db.orm.public.ContributionTask.where({
          contributionId: c.id,
        }).all();
        tasks.sort((a, b) => a.sortOrder - b.sortOrder);
        return {
          ...c,
          repository: repoMap.get(c.repositoryId) ?? null,
          issue: c.issueId ? issueMap.get(c.issueId) ?? null : null,
          pullRequest: c.pullRequestId ? prMap.get(c.pullRequestId) ?? null : null,
          tasks,
        };
      })
    );

    enriched.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return safeJson({ contributions: enriched });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load contributions" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = createContributionSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid contribution payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const repo = await db.orm.public.Repository.where({
      id: parsed.data.repositoryId,
      userId: session.userId,
    }).first();
    if (!repo) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }

    const contrib = await db.orm.public.Contribution.create({
      userId: session.userId,
      repositoryId: repo.id,
      issueId: parsed.data.issueId ?? null,
      pullRequestId: parsed.data.pullRequestId ?? null,
      title: parsed.data.title,
      personalStatus: parsed.data.personalStatus,
      priority: parsed.data.priority,
      category: parsed.data.category,
      deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : null,
      assignedAt: new Date(),
      notes: parsed.data.notes ?? null,
      programName: parsed.data.programName ?? null,
      progressPercent: 0,
      isManualProgress: false,
      lastActivityAt: new Date(),
    });

    const checklist = parsed.data.tasks?.length ? parsed.data.tasks : DEFAULT_CHECKLIST;
    for (let i = 0; i < checklist.length; i++) {
      await db.orm.public.ContributionTask.create({
        contributionId: contrib.id,
        title: checklist[i],
        isCompleted: false,
        sortOrder: i,
      });
    }

    const tasks = await db.orm.public.ContributionTask.where({
      contributionId: contrib.id,
    }).all();

    return safeJson({ contribution: { ...contrib, tasks } }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create contribution" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = patchContributionSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
    }

    const existing = await db.orm.public.Contribution.where({
      id: parsed.data.id,
      userId: session.userId,
    }).first();
    if (!existing) {
      return NextResponse.json({ error: "Contribution not found" }, { status: 404 });
    }

    if (parsed.data.toggleTaskId) {
      const task = await db.orm.public.ContributionTask.where({
        id: parsed.data.toggleTaskId,
        contributionId: existing.id,
      }).first();
      if (task) {
        await db.orm.public.ContributionTask.where({ id: task.id }).update({
          isCompleted: !task.isCompleted,
          completedAt: !task.isCompleted ? new Date() : null,
        });
      }
    }

    if (parsed.data.addTaskTitle) {
      const existingTasks = await db.orm.public.ContributionTask.where({
        contributionId: existing.id,
      }).all();
      await db.orm.public.ContributionTask.create({
        contributionId: existing.id,
        title: parsed.data.addTaskTitle,
        isCompleted: false,
        sortOrder: existingTasks.length,
      });
    }

    const allTasks = await db.orm.public.ContributionTask.where({
      contributionId: existing.id,
    }).all();
    const completedCount = allTasks.filter((t) => t.isCompleted).length;
    const computedProgress = allTasks.length
      ? Math.round((completedCount / allTasks.length) * 100)
      : existing.progressPercent;

    const updated = await db.orm.public.Contribution.where({ id: existing.id }).update({
      personalStatus: parsed.data.personalStatus ?? existing.personalStatus,
      priority: parsed.data.priority ?? existing.priority,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
      deadline:
        parsed.data.deadline !== undefined
          ? parsed.data.deadline
            ? new Date(parsed.data.deadline)
            : null
          : existing.deadline,
      timeInvestedMinutes:
        parsed.data.timeInvestedMinutes ?? existing.timeInvestedMinutes,
      progressPercent: existing.isManualProgress
        ? existing.progressPercent
        : computedProgress,
      lastActivityAt: new Date(),
    });

    allTasks.sort((a, b) => a.sortOrder - b.sortOrder);
    return safeJson({ contribution: { ...updated, tasks: allTasks } });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update contribution" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await requireSession();
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing contribution id" }, { status: 400 });
    }

    const existing = await db.orm.public.Contribution.where({
      id,
      userId: session.userId,
    }).first();
    if (!existing) {
      return NextResponse.json({ error: "Contribution not found" }, { status: 404 });
    }

    await db.orm.public.Contribution.where({ id: existing.id }).delete();
    return NextResponse.json({ deleted: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete contribution" }, { status: 500 });
  }
}
