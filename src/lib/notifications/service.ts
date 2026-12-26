import nodemailer from "nodemailer";
import { db } from "@/prisma/db";
import { getEnv } from "@/lib/env";

export interface CreateNotificationInput {
  userId: string;
  type: string;
  title: string;
  message: string;
  linkUrl?: string;
  entityType?: string;
  entityId?: string;
  dedupeKey?: string;
}

/**
 * Creates a notification if an identical `dedupeKey` doesn't already exist for the user.
 * Optionally sends an email if SMTP is configured and the user opted in.
 */
export async function createNotificationSafe(
  input: CreateNotificationInput
): Promise<boolean> {
  if (input.dedupeKey) {
    const existing = await db.orm.public.Notification.where({
      userId: input.userId,
      dedupeKey: input.dedupeKey,
    }).first();
    if (existing) return false;
  }

  await db.orm.public.Notification.create({
    userId: input.userId,
    type: input.type,
    title: input.title,
    message: input.message,
    linkUrl: input.linkUrl ?? null,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    dedupeKey: input.dedupeKey ?? null,
    isRead: false,
    isDismissed: false,
  });

  // Optional email dispatch
  const env = getEnv();
  if (env.SMTP_HOST) {
    try {
      const user = await db.orm.public.User.where({ id: input.userId }).first();
      const targetEmail = user?.notifyEmail || user?.email;
      if (user?.emailNotifications && targetEmail) {
        const transporter = nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          secure: env.SMTP_PORT === 465,
          auth: env.SMTP_USER
            ? { user: env.SMTP_USER, pass: env.SMTP_PASS }
            : undefined,
        });
        await transporter.sendMail({
          from: env.SMTP_FROM,
          to: targetEmail,
          subject: `[ContribFlow] ${input.title}`,
          text: `${input.message}${input.linkUrl ? `\n\nLink: ${input.linkUrl}` : ""}`,
        });
      }
    } catch (err) {
      console.warn("Optional email notification failed:", err);
    }
  }

  return true;
}
