# GitHub App & OAuth Setup Guide

## 1. Create a GitHub OAuth App or GitHub App

1. Go to **GitHub Settings → Developer settings → GitHub Apps** (or **OAuth Apps**).
2. Set **Homepage URL** to `http://localhost:3000` (or your production domain).
3. Set **Authorization callback URL** to:
   `http://localhost:3000/api/auth/github/callback`
4. Generate a **Client Secret**.
5. Copy `Client ID` and `Client Secret` into `.env`:
   ```env
   GITHUB_CLIENT_ID="..."
   GITHUB_CLIENT_SECRET="..."
   ```

## 2. Configure Webhooks (Optional for Real-Time Updates)

1. Set **Webhook URL** to `https://your-domain.com/api/webhooks/github` (use `smee.io` or `ngrok` for local dev).
2. Generate a random **Webhook Secret** and set `GITHUB_WEBHOOK_SECRET` in `.env`.
3. Subscribe to events:
   - `issues`, `issue_comment`
   - `pull_request`, `pull_request_review`, `pull_request_review_comment`
   - `check_run`, `check_suite`
   - `push`, `repository`

## 3. Permissions Requested

- **Public-only mode** (`/api/auth/github?access=public`): `read:user user:email public_repo`
- **Full mode** (`/api/auth/github`): `read:user user:email repo` (required for private repositories and human-approved write actions).
