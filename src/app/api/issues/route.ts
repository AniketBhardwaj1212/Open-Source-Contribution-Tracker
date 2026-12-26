import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { safeJson } from "@/lib/api/json";

const updateIssueSchema = z.object({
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
  dueDate: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const url = new URL(request.url);
    const state = url.searchParams.get("state");
    const personalStatus = url.searchParams.get("personalStatus");
    const repositoryId = url.searchParams.get("repositoryId");
    const search = url.searchParams.get("search")?.toLowerCase().trim();

    const [issues, repos] = await Promise.all([
      db.orm.public.Issue.where({ userId: session.userId }).all(),
      db.orm.public.Repository.where({ userId: session.userId }).all(),
    ]);

    const repoMap = new Map(repos.map((r) => [r.id, r]));

    let filtered = issues.map((issue) => ({
      ...issue,
      repository: repoMap.get(issue.repositoryId) ?? null,
    }));

    if (state && state !== "ALL") {
      filtered = filtered.filter((i) => i.state === state);
    }
    if (personalStatus && personalStatus !== "ALL") {
      filtered = filtered.filter((i) => i.personalStatus === personalStatus);
    }
    if (repositoryId) {
      filtered = filtered.filter((i) => i.repositoryId === repositoryId);
    }
    if (search) {
      filtered = filtered.filter(
        (i) =>
          i.title.toLowerCase().includes(search) ||
          String(i.number).includes(search) ||
          (i.repository?.fullName || "").toLowerCase().includes(search)
      );
    }

    filtered.sort(
      (a, b) =>
        new Date(b.lastActivityAt || b.updatedAt).getTime() -
        new Date(a.lastActivityAt || a.updatedAt).getTime()
    );

    return safeJson({ issues: filtered });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load issues" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = updateIssueSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid issue update" }, { status: 400 });
    }

    const existing = await db.orm.public.Issue.where({
      id: parsed.data.id,
      userId: session.userId,
    }).first();
    if (!existing) {
      return NextResponse.json({ error: "Issue not found" }, { status: 404 });
    }

    const updated = await db.orm.public.Issue.where({ id: existing.id }).update({
      personalStatus: parsed.data.personalStatus ?? existing.personalStatus,
      dueDate:
        parsed.data.dueDate !== undefined
          ? parsed.data.dueDate
            ? new Date(parsed.data.dueDate)
            : null
          : existing.dueDate,
    });

    return safeJson({ issue: updated });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update issue" }, { status: 500 });
  }
}
