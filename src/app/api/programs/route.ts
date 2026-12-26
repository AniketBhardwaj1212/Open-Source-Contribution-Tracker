import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";

const createProgramSchema = z.object({
  type: z.literal("PROGRAM"),
  name: z.string().min(2),
  description: z.string().optional(),
  labels: z.array(z.string()).default(["WOCS", "Level 1", "Level 2", "Level 3"]),
});

const addProgramIssueSchema = z.object({
  type: z.literal("ISSUE"),
  programId: z.string().min(1),
  issueNumber: z.number().int().positive(),
  issueTitle: z.string().min(2),
  issueUrl: z.string().url(),
  level: z.string().default("Level 1"),
  points: z.number().int().min(0).default(10),
  repositoryId: z.string().optional(),
});

const updateProgramIssueSchema = z.object({
  id: z.string().min(1),
  level: z.string().optional(),
  assignedStatus: z.string().optional(),
  prStatus: z.string().optional(),
  maintainerFeedback: z.string().nullable().optional(),
  completionStatus: z.string().optional(),
  points: z.number().int().min(0).optional(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const programs = await db.orm.public.ContributionProgram.where({
      userId: session.userId,
    }).all();

    const enriched = await Promise.all(
      programs.map(async (prog) => {
        const issues = await db.orm.public.ProgramIssue.where({
          programId: prog.id,
        }).all();
        const totalPoints = issues
          .filter((i) => i.completionStatus === "COMPLETED")
          .reduce((sum, i) => sum + i.points, 0);
        const potentialPoints = issues.reduce((sum, i) => sum + i.points, 0);
        return {
          ...prog,
          issues,
          stats: {
            totalIssues: issues.length,
            completedIssues: issues.filter((i) => i.completionStatus === "COMPLETED")
              .length,
            totalPoints,
            potentialPoints,
          },
        };
      })
    );

    return NextResponse.json({ programs: enriched });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load programs" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();

    if (json?.type === "ISSUE") {
      const parsed = addProgramIssueSchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid program issue" }, { status: 400 });
      }
      const prog = await db.orm.public.ContributionProgram.where({
        id: parsed.data.programId,
        userId: session.userId,
      }).first();
      if (!prog) {
        return NextResponse.json({ error: "Program not found" }, { status: 404 });
      }

      const item = await db.orm.public.ProgramIssue.create({
        programId: prog.id,
        repositoryId: parsed.data.repositoryId ?? null,
        issueNumber: parsed.data.issueNumber,
        issueTitle: parsed.data.issueTitle,
        issueUrl: parsed.data.issueUrl,
        level: parsed.data.level,
        points: parsed.data.points,
      });
      return NextResponse.json({ programIssue: item }, { status: 201 });
    }

    const parsed = createProgramSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid program payload" }, { status: 400 });
    }

    const slug = parsed.data.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");

    const program = await db.orm.public.ContributionProgram.create({
      userId: session.userId,
      name: parsed.data.name,
      slug: `${slug}-${Date.now().toString(36)}`,
      description: parsed.data.description ?? null,
      labelConfigJson: JSON.stringify({ labels: parsed.data.labels }),
      isActive: true,
    });

    return NextResponse.json({ program }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to create program item" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = updateProgramIssueSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid program issue update" }, { status: 400 });
    }

    const issue = await db.orm.public.ProgramIssue.where({
      id: parsed.data.id,
    }).first();
    if (!issue) {
      return NextResponse.json({ error: "Program issue not found" }, { status: 404 });
    }

    const prog = await db.orm.public.ContributionProgram.where({
      id: issue.programId,
      userId: session.userId,
    }).first();
    if (!prog) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updated = await db.orm.public.ProgramIssue.where({ id: issue.id }).update({
      level: parsed.data.level ?? issue.level,
      assignedStatus: parsed.data.assignedStatus ?? issue.assignedStatus,
      prStatus: parsed.data.prStatus ?? issue.prStatus,
      maintainerFeedback:
        parsed.data.maintainerFeedback !== undefined
          ? parsed.data.maintainerFeedback
          : issue.maintainerFeedback,
      completionStatus: parsed.data.completionStatus ?? issue.completionStatus,
      points: parsed.data.points ?? issue.points,
    });

    return NextResponse.json({ programIssue: updated });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update program issue" }, { status: 500 });
  }
}
