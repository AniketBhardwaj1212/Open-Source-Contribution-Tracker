import { db } from "@/prisma/db";
import { createNotificationSafe } from "@/lib/notifications/service";

export interface WebhookProcessResult {
  status: "PROCESSED" | "DUPLICATE" | "IGNORED";
  eventName: string;
  action?: string;
}

/**
 * Processes a validated GitHub webhook payload and updates matching local records.
 */
export async function processGitHubWebhookEvent(params: {
  deliveryId: string;
  eventName: string;
  signatureValid: boolean;
  payload: Record<string, unknown>;
}): Promise<WebhookProcessResult> {
  const { deliveryId, eventName, signatureValid, payload } = params;
  const action = typeof payload.action === "string" ? payload.action : undefined;
  const repoObj = payload.repository as
    | { full_name?: string; id?: number; html_url?: string }
    | undefined;
  const repositoryFullName = repoObj?.full_name ?? null;

  // Prevent duplicate delivery processing
  const existing = await db.orm.public.WebhookEvent.where({
    deliveryId,
  }).first();
  if (existing) {
    return { status: "DUPLICATE", eventName, action };
  }

  const eventRecord = await db.orm.public.WebhookEvent.create({
    deliveryId,
    eventName,
    action: action ?? null,
    repositoryFullName,
    payloadJson: JSON.stringify(payload),
    signatureValid,
    status: "PENDING",
  });

  try {
    if (!repositoryFullName) {
      await db.orm.public.WebhookEvent.where({ id: eventRecord.id }).update({
        status: "PROCESSED",
        processedAt: new Date(),
      });
      return { status: "IGNORED", eventName, action };
    }

    const matchingRepos = await db.orm.public.Repository.where({
      fullName: repositoryFullName,
    }).all();

    for (const repo of matchingRepos) {
      if (eventName === "issues" && payload.issue) {
        const ghIssue = payload.issue as {
          id: number;
          number: number;
          title: string;
          body?: string;
          html_url: string;
          state: string;
          updated_at?: string;
          comments?: number;
        };

        const existingIssue = await db.orm.public.Issue.where({
          repositoryId: repo.id,
          number: ghIssue.number,
        }).first();

        if (existingIssue) {
          await db.orm.public.Issue.where({ id: existingIssue.id }).update({
            title: ghIssue.title,
            state: ghIssue.state,
            personalStatus:
              ghIssue.state === "closed"
                ? "COMPLETED"
                : existingIssue.personalStatus,
            commentsCount: ghIssue.comments ?? existingIssue.commentsCount,
            lastActivityAt: new Date(),
          });

          if (action === "closed") {
            await createNotificationSafe({
              userId: repo.userId,
              type: "ISSUE_CLOSED",
              title: `Issue #${ghIssue.number} closed`,
              message: `${repo.fullName}: ${ghIssue.title}`,
              linkUrl: ghIssue.html_url,
              entityType: "Issue",
              entityId: existingIssue.id,
              dedupeKey: `wh-issue-closed-${deliveryId}`,
            });
          }
        }
      } else if (eventName === "pull_request" && payload.pull_request) {
        const ghPr = payload.pull_request as {
          id: number;
          number: number;
          title: string;
          html_url: string;
          state: string;
          merged?: boolean;
          merged_at?: string | null;
          draft?: boolean;
        };
        const existingPr = await db.orm.public.PullRequest.where({
          repositoryId: repo.id,
          number: ghPr.number,
        }).first();

        if (existingPr) {
          const nextState = ghPr.merged ? "merged" : ghPr.state;
          await db.orm.public.PullRequest.where({ id: existingPr.id }).update({
            title: ghPr.title,
            state: nextState,
            isDraft: Boolean(ghPr.draft),
            mergedAt: ghPr.merged_at ? new Date(ghPr.merged_at) : existingPr.mergedAt,
            lastActivityAt: new Date(),
          });

          if (ghPr.merged) {
            await createNotificationSafe({
              userId: repo.userId,
              type: "PR_MERGED",
              title: `PR #${ghPr.number} merged!`,
              message: `${repo.fullName}: ${ghPr.title}`,
              linkUrl: ghPr.html_url,
              entityType: "PullRequest",
              entityId: existingPr.id,
              dedupeKey: `wh-pr-merged-${existingPr.id}`,
            });
          }
        }
      } else if (eventName === "pull_request_review" && payload.review && payload.pull_request) {
        const ghPr = payload.pull_request as { number: number; title: string; html_url: string };
        const review = payload.review as {
          id: number;
          state: string;
          body?: string;
          user?: { login?: string };
          submitted_at?: string;
        };

        const existingPr = await db.orm.public.PullRequest.where({
          repositoryId: repo.id,
          number: ghPr.number,
        }).first();

        if (existingPr) {
          const normalizedState = review.state.toUpperCase();
          const reviewStatus =
            normalizedState === "CHANGES_REQUESTED"
              ? "CHANGES_REQUESTED"
              : normalizedState === "APPROVED"
                ? "APPROVED"
                : existingPr.reviewStatus;

          await db.orm.public.PullRequest.where({ id: existingPr.id }).update({
            reviewStatus,
            lastActivityAt: new Date(),
          });

          await createNotificationSafe({
            userId: repo.userId,
            type:
              normalizedState === "CHANGES_REQUESTED"
                ? "PR_CHANGES_REQUESTED"
                : "PR_REVIEWED",
            title: `PR #${ghPr.number} reviewed (${normalizedState})`,
            message: `${review.user?.login || "Reviewer"} reviewed ${repo.fullName}#${ghPr.number}`,
            linkUrl: ghPr.html_url,
            entityType: "PullRequest",
            entityId: existingPr.id,
            dedupeKey: `wh-pr-review-${review.id}`,
          });
        }
      } else if (
        (eventName === "issue_comment" || eventName === "pull_request_review_comment") &&
        payload.comment
      ) {
        const comment = payload.comment as { html_url?: string; user?: { login?: string } };
        await createNotificationSafe({
          userId: repo.userId,
          type: "COMMENT_ADDED",
          title: `New comment in ${repo.fullName}`,
          message: `${comment.user?.login || "Someone"} commented on ${repositoryFullName}`,
          linkUrl: comment.html_url ?? repo.url,
          entityType: "Repository",
          entityId: repo.id,
          dedupeKey: `wh-comment-${deliveryId}`,
        });
      } else if (eventName === "check_run" || eventName === "check_suite") {
        await db.orm.public.ActivityLog.create({
          userId: repo.userId,
          repositoryId: repo.id,
          source: "GITHUB",
          eventType: eventName.toUpperCase(),
          title: `${eventName} ${action || "updated"} in ${repo.fullName}`,
          url: repo.url,
          occurredAt: new Date(),
        });
      } else if (eventName === "push" || eventName === "repository") {
        await db.orm.public.ActivityLog.create({
          userId: repo.userId,
          repositoryId: repo.id,
          source: "GITHUB",
          eventType: eventName.toUpperCase(),
          title: `${eventName} event on ${repo.fullName}`,
          url: repo.url,
          occurredAt: new Date(),
        });
      }
    }

    await db.orm.public.WebhookEvent.where({ id: eventRecord.id }).update({
      status: "PROCESSED",
      processedAt: new Date(),
    });
    return { status: "PROCESSED", eventName, action };
  } catch (error) {
    await db.orm.public.WebhookEvent.where({ id: eventRecord.id }).update({
      status: "FAILED",
      errorMessage: error instanceof Error ? error.message : "Webhook processing error",
    });
    throw error;
  }
}
