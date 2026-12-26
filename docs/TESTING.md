# Testing Documentation

ContribFlow uses **Vitest** and **React Testing Library** for automated testing.

## Running Tests

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

## Test Coverage

- `tests/crypto-and-auth.test.ts`: AES-256-GCM token encryption/decryption, tampered payload rejection, GitHub webhook HMAC-SHA256 verification, JWT session signing/verification, and rate limiting.
- `tests/github-sync-and-ai.test.ts`: PR review status derivation, CI check status derivation, deterministic AI issue analysis, next-action recommendations, and API route 401 authorization checks.
- `tests/webhook-and-ui.test.tsx`: UI component rendering (`StatusBadge`, `EmptyState`, `Card`) and `/api/health` endpoint verification.
