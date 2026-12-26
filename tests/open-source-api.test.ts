// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  repositories: [] as Array<Record<string, unknown>>,
  syncPublicForks: vi.fn(async () => ({ repositoriesReceived: 3, publicOwnedForks: 1, repositoriesSynced: 3, errors: [] as string[] })),
}));

vi.mock("@/prisma/db", () => ({
  db: { orm: { public: {
    Repository: { where: () => ({ all: async () => state.repositories }) },
    GitHubAccount: { where: () => ({ first: async () => ({ id: "account-1" }) }) },
  } } },
}));
vi.mock("@/lib/session", () => ({
  requireSession: async () => ({ userId: "user-1" }),
  UnauthorizedError: class UnauthorizedError extends Error {},
}));
vi.mock("@/lib/github/client", () => ({
  getGitHubClientForUser: async () => ({ login: "connected-user" }),
  GitHubAuthError: class GitHubAuthError extends Error {},
}));
vi.mock("@/lib/github/open-source-sync", () => ({ syncPublicForks: state.syncPublicForks }));
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: () => ({ allowed: true }) }));

import { GET, POST } from "@/app/api/open-source/route";
import { syncPublicForks } from "@/lib/github/open-source-sync";

describe("Open Source API", () => {
  beforeEach(() => {
    state.repositories = [
      { id: "fork", userId: "user-1", fullName: "connected-user/fork", isOwned: true, isFork: true, isPrivate: false },
      { id: "private", userId: "user-1", fullName: "connected-user/private", isOwned: true, isFork: true, isPrivate: true },
      { id: "original", userId: "user-1", fullName: "connected-user/original", isOwned: true, isFork: false, isPrivate: false },
    ];
    state.syncPublicForks.mockClear();
  });

  it("exports the actual synchronization function as callable", () => {
    expect(typeof syncPublicForks).toBe("function");
  });

  it("returns only public owned forks", async () => {
    const response = await GET();
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.totalPublicForks).toBe(1);
    expect(payload.repositories.map((repo: { id: string }) => repo.id)).toEqual(["fork"]);
  });

  it("invokes the public fork sync service and returns its records", async () => {
    const response = await POST();
    const payload = await response.json();
    expect(state.syncPublicForks).toHaveBeenCalledWith({ login: "connected-user" });
    expect(response.status).toBe(200);
    expect(payload.totalPublicForks).toBe(1);
    expect(payload.repositories[0].parentFullName).toBeUndefined();
  });

  it("returns an upstream error without exposing credentials", async () => {
    state.syncPublicForks.mockRejectedValueOnce(Object.assign(new Error("Bad credentials"), { status: 401 }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const response = await POST();
    const payload = await response.json();
    expect(response.status).toBe(401);
    expect(payload.error).toContain("HTTP 401");
    expect(payload.error).not.toContain("token");
    errorSpy.mockRestore();
  });
});
