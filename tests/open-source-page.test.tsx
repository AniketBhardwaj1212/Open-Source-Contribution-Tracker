// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import OpenSourcePage from "@/app/open-source/page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Open Source explorer page", () => {
  it("shows the empty state when sync returns no public forks", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const body = init?.method === "POST"
        ? { summary: { errors: [] }, repositories: [], totalPublicForks: 0 }
        : { githubConnected: true, repositories: [], totalPublicForks: 0 };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<OpenSourcePage />);
    expect(await screen.findByText("No public forks found")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/open-source", { method: "POST" });
  });

  it("renders a retryable error when repository data cannot load", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "Database unavailable" }), { status: 500 })));

    render(<OpenSourcePage />);
    expect(await screen.findByText("Repositories unavailable")).toBeInTheDocument();
    expect(screen.getByText("Database unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
