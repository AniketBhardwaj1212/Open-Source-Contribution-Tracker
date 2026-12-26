# ContribFlow API Documentation

All protected endpoints require an authenticated `cf_session` HTTP-only cookie.

## Authentication & Status
- `GET /api/health` — Service health & integration configuration flags.
- `GET /api/auth/github` — Initiates GitHub OAuth flow (`?access=public` for `public_repo` scope, default `repo`).
- `GET /api/auth/github/callback` — OAuth callback, encrypts tokens, sets session cookie.
- `POST /api/auth/disconnect` — Marks GitHub account disconnected (`{ logout?: boolean }`).
- `GET /api/auth/me` — Returns current user & connection metadata (tokens never exposed).

## Synchronization & Webhooks
- `GET /api/sync` — Lists recent `SyncJob` records.
- `POST /api/sync` — Runs `syncAllForUser` (`?background=true` enqueues via BullMQ when Redis is available).
- `POST /api/webhooks/github` — Validates `x-hub-signature-256`, deduplicates by `x-github-delivery`, processes GitHub events.

## Workspace Resources
- `GET / POST / PATCH /api/repositories` — List, manually add, or update repository groups/notes.
- `GET / PATCH /api/issues` — List assigned issues and update `personalStatus` / `dueDate`.
- `GET /api/pull-requests` — List PRs with computed review status, CI status, and inactivity days.
- `GET / POST / PATCH / DELETE /api/contributions` — Manage contributions and checklist tasks.
- `GET / POST / PATCH /api/programs` — Manage WOCS and custom contribution programs & issues.
- `GET / PATCH /api/notifications` — List, mark read, snooze, or dismiss notifications.
- `GET / POST /api/ai` — Issue analyzer, next-action recommendations, weekly summary, and chat.
- `GET / POST / PATCH /api/audit-actions` — Queue, approve/execute, or reject external GitHub write actions.
- `GET / PATCH /api/settings` — Manage notification preferences and automation schedules.
- `GET /api/dashboard` — Aggregated overview metrics, dashboard sections, and analytics series.
