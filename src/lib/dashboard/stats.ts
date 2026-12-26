type IssueRecord = { isAssignedToUser: boolean; state: string; personalStatus: string };
type PullRequestRecord = { state: string; reviewStatus: string };
type ContributionRecord = { deadline: Date | null; personalStatus: string };

export function calculateDashboardOverview(
  repos: unknown[],
  issues: IssueRecord[],
  pullRequests: PullRequestRecord[],
  contributions: ContributionRecord[],
  now = Date.now(),
) {
  return {
    totalRepositories: repos.length,
    assignedIssues: issues.filter((issue) => issue.isAssignedToUser).length,
    openIssues: issues.filter((issue) => issue.isAssignedToUser && issue.state === "open").length,
    issuesInProgress: issues.filter((issue) => issue.isAssignedToUser && issue.personalStatus === "IN_PROGRESS").length,
    openPullRequests: pullRequests.filter((pr) => pr.state === "open").length,
    prsAwaitingReview: pullRequests.filter((pr) => pr.state === "open" && pr.reviewStatus === "AWAITING_REVIEW").length,
    prsRequiringChanges: pullRequests.filter((pr) => pr.state === "open" && pr.reviewStatus === "CHANGES_REQUESTED").length,
    mergedPullRequests: pullRequests.filter((pr) => pr.state === "merged").length,
    overdueTasks: contributions.filter((contribution) =>
      contribution.deadline && new Date(contribution.deadline).getTime() < now &&
      contribution.personalStatus !== "COMPLETED" && contribution.personalStatus !== "CANCELLED"
    ).length,
  };
}
