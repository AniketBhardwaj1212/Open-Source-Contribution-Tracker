import { NextResponse } from "next/server";
import { db } from "@/prisma/db";
import { clearSessionCookie, requireSession, UnauthorizedError } from "@/lib/session";

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const body = await request.json().catch(() => ({}));
    const logout = Boolean((body as { logout?: boolean }).logout);

    const accounts = await db.orm.public.GitHubAccount.where({
      userId: session.userId,
    }).all();

    for (const acc of accounts) {
      await db.orm.public.GitHubAccount.where({ id: acc.id }).update({
        isConnected: false,
        revokedAt: new Date(),
      });
    }

    await db.orm.public.ActivityLog.create({
      userId: session.userId,
      actorLogin: session.username,
      source: "SYSTEM",
      eventType: "GITHUB_DISCONNECTED",
      title: "Disconnected GitHub account",
      occurredAt: new Date(),
    });

    if (logout) {
      await clearSessionCookie();
    }

    return NextResponse.json({ disconnected: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to disconnect GitHub" }, { status: 500 });
  }
}
