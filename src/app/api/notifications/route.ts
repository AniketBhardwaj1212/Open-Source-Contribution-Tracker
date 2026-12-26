import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";

const patchNotificationSchema = z.object({
  id: z.string().optional(),
  action: z.enum(["READ", "READ_ALL", "DISMISS", "SNOOZE"]),
  snoozeHours: z.number().int().min(1).max(168).default(24),
});

export async function GET() {
  try {
    const session = await requireSession();
    const notifications = await db.orm.public.Notification.where({
      userId: session.userId,
    }).all();

    const now = Date.now();
    const visible = notifications
      .filter((n) => !n.isDismissed)
      .filter((n) => !n.snoozedUntil || new Date(n.snoozedUntil).getTime() <= now)
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );

    return NextResponse.json({
      notifications: visible,
      unreadCount: visible.filter((n) => !n.isRead).length,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load notifications" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = patchNotificationSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid notification action" }, { status: 400 });
    }

    if (parsed.data.action === "READ_ALL") {
      const unread = await db.orm.public.Notification.where({
        userId: session.userId,
        isRead: false,
      }).all();
      for (const n of unread) {
        await db.orm.public.Notification.where({ id: n.id }).update({
          isRead: true,
        });
      }
      return NextResponse.json({ updated: unread.length });
    }

    if (!parsed.data.id) {
      return NextResponse.json({ error: "Notification id required" }, { status: 400 });
    }

    const existing = await db.orm.public.Notification.where({
      id: parsed.data.id,
      userId: session.userId,
    }).first();
    if (!existing) {
      return NextResponse.json({ error: "Notification not found" }, { status: 404 });
    }

    if (parsed.data.action === "READ") {
      await db.orm.public.Notification.where({ id: existing.id }).update({
        isRead: true,
      });
    } else if (parsed.data.action === "DISMISS") {
      await db.orm.public.Notification.where({ id: existing.id }).update({
        isDismissed: true,
      });
    } else if (parsed.data.action === "SNOOZE") {
      const snoozedUntil = new Date(
        Date.now() + parsed.data.snoozeHours * 60 * 60 * 1000
      );
      await db.orm.public.Notification.where({ id: existing.id }).update({
        snoozedUntil,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update notification" }, { status: 500 });
  }
}
