# Deployment Guide

## Docker Compose (Recommended)

1. Copy `.env.example` to `.env` and fill in production secrets:
   - `SESSION_SECRET` (32+ random characters)
   - `TOKEN_ENCRYPTION_KEY` (64 hex characters = 32 bytes)
   - `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_WEBHOOK_SECRET`
2. Start all services (PostgreSQL, Redis, Next.js Web, BullMQ Worker):
   ```bash
   docker compose up -d --build
   ```
3. Run database migrations inside the web container:
   ```bash
   docker compose exec web npx prisma db migrate
   ```

## Bare-Metal / Node.js Deployment

1. Ensure PostgreSQL 15+ and Redis 7+ are running.
2. Run:
   ```bash
   npm ci
   npx prisma contract emit
   npx prisma db migrate
   npm run build
   npm run start
   ```
3. Start the background worker as a managed process:
   ```bash
   npm run worker
   ```
