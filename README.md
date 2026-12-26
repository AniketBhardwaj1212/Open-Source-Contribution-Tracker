# Master Prompt: Create a Professional README.md for ContribFlow

Act as a senior technical writer, open-source maintainer, and GitHub README designer.

Your task is to create a polished, professional, developer-friendly `README.md` for my project **ContribFlow**.

## Project Overview

**Project Name:** ContribFlow

**Tagline:** AI-Powered Open Source Contribution Command Center

ContribFlow is a full-stack personal Open Source Contribution Management Platform built with:

- Next.js App Router
- TypeScript
- Tailwind CSS
- Prisma 8
- PostgreSQL
- Redis
- BullMQ
- Octokit

## Why I Built This

Use this personal story in the README:

"I was tired of checking multiple GitHub repositories just to find the issues assigned to me. I also tend to forget things when managing contributions across different projects.

Then an idea struck me:

Why not build something that does all of this for me?

That's how ContribFlow was born — a single place to manage assigned issues, pull requests, repositories, and open-source contributions without constantly switching between GitHub repositories."

## Core Capabilities

### 1. Real GitHub Integration
- OAuth / GitHub App authorization.
- AES-256-GCM encrypted token storage.
- Token refresh handling.
- Revoked-token detection.
- Disconnect and reconnect support.

### 2. Automated Synchronization
- Sync owned, contributed, starred, and forked repositories.
- Track assigned issues with independent personal statuses.
- Monitor pull requests and review states.
- Track CI check statuses.
- Detect inactive contributions.

### 3. Real-Time Webhooks & Background Worker
- HMAC-SHA256 webhook signature validation.
- Duplicate delivery prevention.
- BullMQ background processing.
- Periodic reconciliation every 15 minutes.

### 4. Contribution Workspace
- Personal issue statuses.
- Custom checklists.
- Deadlines and priorities.
- Time-invested tracking.
- Personal notes without overwriting GitHub data.

### 5. Open Source Program Tracker
- Track Level 1, Level 2, and Level 3 issues.
- Custom labels.
- PR submission statuses.
- Personal leaderboard points.

### 6. AI Contribution Assistant
- Issue analyzer.
- Next-action recommendations.
- Weekly contribution summaries.
- Workspace chat.
- OpenAI-compatible `AI_API_KEY` support.
- Deterministic local fallback.

### 7. Safety & Audit Logs
- Human-in-the-loop approval queue.
- Approval before external GitHub write actions.
- Support for comments, issue closure, PR merges, and issue creation.
- Audit logging.

## README Structure

Create the README with the following sections in this exact order:

1. Project title and tagline.
2. GitHub badges.
3. Project introduction.
4. Why I Built This.
5. Core Features.
6. Tech Stack.
7. Getting Started.
8. Prerequisites.
9. Environment Configuration.
10. Running Locally.
11. Running Background Workers.
12. Docker Setup.
13. Documentation.
14. Project Roadmap.
15. Contributing.
16. License.

## GitHub Badges

Include professional badges for:

- GitHub Stars
- GitHub Forks
- GitHub Issues
- License

Repository URL:

`https://github.com/AniketBhardwaj1212/Open-Source-Contribution-Tracker`

Use the correct GitHub username and repository name in badge URLs.

## Getting Started Commands

Include these commands:

### Clone Repository
```bash
git clone https://github.com/AniketBhardwaj1212/Open-Source-Contribution-Tracker.git
cd Open-Source-Contribution-Tracker
```

### Install Dependencies
```bash
npm install
```

### Environment Configuration
```bash
cp .env.example .env
```

Explain that users must configure PostgreSQL, GitHub OAuth credentials, encryption key, Redis, and optional AI API key in `.env`.

### Generate Prisma Contract
```bash
npx prisma contract emit
```

### Run Database Migrations
```bash
npx prisma db migrate
```

### Start Development Server
```bash
npm run dev
```

### Start Background Worker
```bash
npm run worker
```

### Docker
```bash
docker compose up --build
```

Mention that Redis must be running for background workers.

## Documentation Links

Include:

- [Project Status & Checklist](./PROJECT_STATUS.md)
- [API Reference](./docs/API.md)
- [GitHub App & OAuth Setup](./docs/GITHUB_APP_SETUP.md)
- [Deployment Guide](./docs/DEPLOYMENT.md)
- [Testing Guide](./docs/TESTING.md)

## Roadmap

Create a clean checklist based on the actual implementation.

Do not mark features as completed unless they are verified in the codebase.

Include relevant future improvements such as:
- Complete end-to-end OAuth verification.
- Dashboard analytics improvements.
- Expanded contribution insights.
- Production deployment.

## Important Instructions

1. First inspect the existing repository structure and implementation.
2. Verify the actual features, scripts, environment variables, and documentation paths.
3. Do not invent commands, APIs, features, or configuration variables.
4. Do not claim that unverified features are production-ready.
5. Do not expose secrets or real environment variable values.
6. Keep the README clean, concise, and professional.
7. Use proper Markdown formatting, tables, badges, and code blocks.
8. Make it visually appealing on GitHub without unnecessary decoration.
9. Do not add a screenshots section.
10. Do not add screenshot placeholders, image links, or fake preview images.
11. Preserve existing project functionality; only create or update `README.md`.
12. Do not modify application source code, database schema, migrations, or configuration files.
13. Do not commit or push changes.

## Final Deliverable

Create or update the root-level `README.md`.

After completion, provide:
- A summary of README improvements.
- Any features or setup instructions that could not be verified.
- Any missing documentation or files referenced by the README.
