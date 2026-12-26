import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/prisma/db";
import { requireSession, UnauthorizedError } from "@/lib/session";

const updateSettingsSchema = z.object({
  emailNotifications: z.boolean().optional(),
  notifyEmail: z.string().email().nullable().optional(),
  inactiveDaysThreshold: z.number().int().min(1).max(60).optional(),
  automationId: z.string().optional(),
  automationEnabled: z.boolean().optional(),
  automationCron: z.string().optional(),
});

export async function GET() {
  try {
    const session = await requireSession();
    const [user, automations] = await Promise.all([
      db.orm.public.User.where({ id: session.userId }).first(),
      db.orm.public.Automation.where({ userId: session.userId }).all(),
    ]);

    return NextResponse.json({
      preferences: user
        ? {
            emailNotifications: user.emailNotifications,
            notifyEmail: user.notifyEmail,
            inactiveDaysThreshold: user.inactiveDaysThreshold,
          }
        : null,
      automations,
    });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await requireSession();
    const json = await request.json();
    const parsed = updateSettingsSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid settings payload" }, { status: 400 });
    }

    if (parsed.data.automationId) {
      const auto = await db.orm.public.Automation.where({
        id: parsed.data.automationId,
        userId: session.userId,
      }).first();
      if (auto) {
        await db.orm.public.Automation.where({ id: auto.id }).update({
          enabled: parsed.data.automationEnabled ?? auto.enabled,
          cronExpression: parsed.data.automationCron ?? auto.cronExpression,
        });
      }
    }

    const user = await db.orm.public.User.where({ id: session.userId }).first();
    if (user) {
      await db.orm.public.User.where({ id: user.id }).update({
        emailNotifications:
          parsed.data.emailNotifications ?? user.emailNotifications,
        notifyEmail:
          parsed.data.notifyEmail !== undefined
            ? parsed.data.notifyEmail
            : user.notifyEmail,
        inactiveDaysThreshold:
          parsed.data.inactiveDaysThreshold ?? user.inactiveDaysThreshold,
      });
    }

    return NextResponse.json({ updated: true });
  } catch (err) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: err.message }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update settings" }, { status: 500 });
  }
}
