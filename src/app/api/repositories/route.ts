import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";
import { safeJson } from "@/lib/api/json";

const createRepoSchema = z.object({
  fullName: z.string().min(3).regex(/^[^/]+\/[^/]+$/, "Expected owner/repo format"),
  description: z.string().optional(),
  language: z.string().optional(),
  groupType: z
    .enum(["ACTIVE", "ARCHIVED", "PRIORITY", "WOCS", "PERSONAL", "OTHER"])
    .default("ACTIVE"),
  notes: z.string().optional(),
});

const updateRepoSchema = z.object({
  id: z.string().min(1),
  groupType: z
    .enum(["ACTIVE", "ARCHIVED", "PRIORITY", "WOCS", "PERSONAL", "OTHER"])
    .optional(),
  notes: z.string().nullable().optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const url = new URL(request.url);
    const groupType = url.searchParams.get("groupType");
    const search = url.searchParams.get("search")?.toLowerCase().trim();

    let repos = await db.orm.public.Repository.where({ userId: session.userId }).all();
    if (groupType && groupType !== "ALL") {
      repos = repos.filter((r) => r.groupType === groupType);
    }
    if (search) {
      repos = repos.filter(
        (r) =>
          r.fullName.toLowerCase().includes(search) ||
          (r.description || "").toLowerCase().includes(search) ||
          (r.language || "").toLowerCase().includes(search)
      );
    }
    repos.sort(
      (a, b) =>
        new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return safeJson({ repositories: repos });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load repositories" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = createRepoSchema.safeParse(json);
    if (!parsed.success) {
      return safeJson(
        { error: "Invalid repository payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const [owner, name] = parsed.data.fullName.split("/");
    const existing = await db.orm.public.Repository.where({
      userId: session.userId,
      fullName: parsed.data.fullName,
    }).first();

    if (existing) {
      return NextResponse.json(
        { error: "Repository already tracked", repository: existing },
        { status: 409 }
      );
    }

    const repo = await db.orm.public.Repository.create({
      userId: session.userId,
      githubRepoId: BigInt(Date.now()),
      owner,
      name,
      fullName: parsed.data.fullName,
      description: parsed.data.description ?? null,
      url: `https://github.com/${parsed.data.fullName}`,
      defaultBranch: "main",
      isPrivate: false,
      language: parsed.data.language ?? null,
      isManual: true,
      groupType: parsed.data.groupType,
      notes: parsed.data.notes ?? null,
    });

    return safeJson({ repository: repo }, { status: 201 });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to add repository" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = updateRepoSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
    }

    const existing = await db.orm.public.Repository.where({
      id: parsed.data.id,
      userId: session.userId,
    }).first();
    if (!existing) {
      return NextResponse.json({ error: "Repository not found" }, { status: 404 });
    }

    const updated = await db.orm.public.Repository.where({ id: existing.id }).update({
      groupType: parsed.data.groupType ?? existing.groupType,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
    });

    return safeJson({ repository: updated });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update repository" }, { status: 500 });
  }
}
