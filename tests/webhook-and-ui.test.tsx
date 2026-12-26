import React from "react";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { CircleDot } from "lucide-react";
import { StatusBadge, EmptyState, Card } from "@/components/ui";

describe("UI Components & Health Endpoint", () => {
  it("renders StatusBadge with formatted label", () => {
    render(<StatusBadge value="CHANGES_REQUESTED" />);
    expect(screen.getByText("CHANGES REQUESTED")).toBeInTheDocument();
  });

  it("renders EmptyState with title and description", () => {
    render(
      <EmptyState
        icon={CircleDot}
        title="No issues found"
        description="Sync GitHub to import issues."
      />
    );
    expect(screen.getByText("No issues found")).toBeInTheDocument();
    expect(screen.getByText("Sync GitHub to import issues.")).toBeInTheDocument();
  });

  it("renders Card children", () => {
    render(
      <Card>
        <span>Workspace Card</span>
      </Card>
    );
    expect(screen.getByText("Workspace Card")).toBeInTheDocument();
  });

  it("returns ok from /api/health", async () => {
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.status).toBe("ok");
    expect(json.service).toBe("ContribFlow");
  });
});
