import { describe, expect, it } from "vitest";
import { calculateDashboardOverview } from "./stats";

describe("calculateDashboardOverview assigned issue counts", () => {
  it("counts all assigned issues, only assigned in-progress issues, and excludes PRs upstream", () => {
    const overview = calculateDashboardOverview(
      [],
      [
        { isAssignedToUser: true, state: "open", personalStatus: "IN_PROGRESS" },
        { isAssignedToUser: true, state: "closed", personalStatus: "COMPLETED" },
        { isAssignedToUser: false, state: "open", personalStatus: "IN_PROGRESS" },
      ],
      [],
      [],
    );

    expect(overview.assignedIssues).toBe(2);
    expect(overview.openIssues).toBe(1);
    expect(overview.issuesInProgress).toBe(1);
  });
});
