// @vitest-environment node
import { describe, it, expect, beforeEach } from "vitest";
import crypto from "crypto";
import {
  encryptToken,
  decryptToken,
  verifyGitHubWebhookSignature,
} from "@/lib/crypto";
import { signSessionToken, verifySessionToken } from "@/lib/session";
import { checkRateLimit, resetRateLimitStore } from "@/lib/rate-limit";

describe("Security, Encryption, Session & Rate Limiting", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("encrypts and decrypts GitHub tokens with AES-256-GCM", () => {
    const rawToken = "gho_superSecretTestToken123456";
    const encrypted = encryptToken(rawToken);
    expect(encrypted).not.toContain(rawToken);
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(decryptToken(encrypted)).toBe(rawToken);
  });

  it("rejects tampered encrypted payloads", () => {
    const encrypted = encryptToken("gho_secret");
    const parts = encrypted.split(":");
    parts[3] = Buffer.from("tampered").toString("base64");
    expect(() => decryptToken(parts.join(":"))).toThrow();
  });

  it("validates GitHub webhook HMAC-SHA256 signatures safely", () => {
    const secret = "webhook-test-secret";
    const body = JSON.stringify({ action: "opened", number: 42 });
    const sig =
      "sha256=" +
      crypto.createHmac("sha256", secret).update(body).digest("hex");

    expect(verifyGitHubWebhookSignature(body, sig, secret)).toBe(true);
    expect(verifyGitHubWebhookSignature(body, "sha256=invalid", secret)).toBe(false);
    expect(verifyGitHubWebhookSignature(body, null, secret)).toBe(false);
  });

  it("signs and verifies HTTP-only session JWTs", async () => {
    const jwt = await signSessionToken({
      userId: "user_123",
      username: "octocat",
      role: "USER",
    });
    const verified = await verifySessionToken(jwt);
    expect(verified).toEqual({
      userId: "user_123",
      username: "octocat",
      role: "USER",
    });
    expect(await verifySessionToken("invalid.jwt.token")).toBeNull();
  });

  it("enforces sliding window rate limits", () => {
    const key = "test:user";
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const third = checkRateLimit(key, 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
  });
});
