import { getEnv, isAIConfigured } from "@/lib/env";

export interface IssueAnalysisInput {
  repoFullName: string;
  number: number;
  title: string;
  body?: string | null;
  labels?: string[];
}

export interface IssueAnalysisResult {
  summary: string;
  whyItMatters: string;
  expectedImplementation: string;
  potentialFiles: string[];
  complexity: "LOW" | "MEDIUM" | "HIGH";
  edgeCases: string[];
  implementationPlan: string[];
  testingStrategy: string[];
  source: "llm" | "deterministic";
}

export interface NextActionRecommendation {
  title: string;
  reason: string;
  priority: "URGENT" | "HIGH" | "MEDIUM" | "LOW";
  linkUrl?: string;
}

async function callConfiguredLLM(
  systemPrompt: string,
  userPrompt: string
): Promise<string | null> {
  if (!isAIConfigured()) return null;
  const env = getEnv();

  try {
    const res = await fetch(`${env.AI_BASE_URL.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.AI_API_KEY}`,
      },
      body: JSON.stringify({
        model: env.AI_MODEL,
        temperature: 0.3,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!res.ok) {
      console.warn("AI API call failed with status:", res.status);
      return null;
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? null;
  } catch (err) {
    console.warn("AI API request error:", err);
    return null;
  }
}

export async function analyzeIssue(
  input: IssueAnalysisInput
): Promise<IssueAnalysisResult> {
  const labels = input.labels ?? [];
  const llmResponse = await callConfiguredLLM(
    "You are an expert open-source engineering assistant. Return concise, actionable JSON with keys: summary, whyItMatters, expectedImplementation, potentialFiles (array), complexity (LOW|MEDIUM|HIGH), edgeCases (array), implementationPlan (array), testingStrategy (array). Never claim tests or code were verified.",
    `Repository: ${input.repoFullName}\nIssue #${input.number}: ${input.title}\nLabels: ${labels.join(", ")}\nDescription:\n${input.body || "No description provided."}`
  );

  if (llmResponse) {
    try {
      const cleaned = llmResponse
        .replace(/^```json\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      const parsed = JSON.parse(cleaned) as Partial<IssueAnalysisResult>;
      if (parsed.summary && Array.isArray(parsed.implementationPlan)) {
        return {
          summary: parsed.summary,
          whyItMatters: parsed.whyItMatters || "Addresses a tracked repository issue.",
          expectedImplementation:
            parsed.expectedImplementation || "Implement the requested fix or enhancement cleanly.",
          potentialFiles: parsed.potentialFiles || [],
          complexity: parsed.complexity || "MEDIUM",
          edgeCases: parsed.edgeCases || [],
          implementationPlan: parsed.implementationPlan,
          testingStrategy: parsed.testingStrategy || ["Add unit and integration tests."],
          source: "llm",
        };
      }
    } catch {
      // Fall through to deterministic analyzer if LLM didn't return strict JSON
    }
  }

  const lower = `${input.title} ${input.body || ""}`.toLowerCase();
  const isBug = labels.some((l) => l.toLowerCase().includes("bug")) || lower.includes("fix") || lower.includes("error");
  const isDoc = labels.some((l) => l.toLowerCase().includes("doc")) || lower.includes("readme");
  const complexity: "LOW" | "MEDIUM" | "HIGH" = isDoc
    ? "LOW"
    : lower.includes("refactor") || lower.includes("migration") || lower.includes("architecture")
      ? "HIGH"
      : "MEDIUM";

  return {
    summary: `${isBug ? "Bug fix" : "Enhancement"} for ${input.repoFullName}#${input.number}: ${input.title}.`,
    whyItMatters: isBug
      ? "Resolves incorrect behavior reported in the repository and prevents regressions."
      : "Improves contributor/user experience and advances repository milestones.",
    expectedImplementation: isBug
      ? "Reproduce the failure case, isolate the root cause, apply a minimal fix, and cover it with a regression test."
      : "Design the requested behavior following existing repository conventions and add test coverage.",
    potentialFiles: [
      "Search repository for keywords from the issue title",
      "Check related test files and module entrypoints",
    ],
    complexity,
    edgeCases: [
      "Null / empty input handling",
      "Backwards compatibility with existing callers",
      "Error state and boundary conditions",
    ],
    implementationPlan: [
      "Reproduce or trace the existing code path locally",
      "Identify affected modules and edge cases",
      "Implement the change with minimal diff",
      "Add regression unit/integration tests",
      "Run full repository lint, typecheck, and test suite",
    ],
    testingStrategy: [
      "Add unit tests covering the primary behavior and edge cases",
      "Verify no existing tests break",
    ],
    source: "deterministic",
  };
}

export function computeNextActionRecommendations(params: {
  issues: Array<{
    id: string;
    number: number;
    title: string;
    url: string;
    state: string;
    personalStatus: string;
    lastActivityAt: Date | null;
    repoFullName: string;
  }>;
  pullRequests: Array<{
    id: string;
    number: number;
    title: string;
    url: string;
    state: string;
    reviewStatus: string;
    ciStatus: string;
    lastActivityAt: Date | null;
    repoFullName: string;
  }>;
  inactiveDaysThreshold?: number;
}): NextActionRecommendation[] {
  const thresholdDays = params.inactiveDaysThreshold ?? 5;
  const now = Date.now();
  const recommendations: NextActionRecommendation[] = [];

  for (const pr of params.pullRequests) {
    if (pr.state !== "open") continue;
    if (pr.ciStatus === "FAILING") {
      recommendations.push({
        title: `Fix failing CI on PR #${pr.number} (${pr.repoFullName})`,
        reason: `CI checks are currently failing on "${pr.title}".`,
        priority: "URGENT",
        linkUrl: pr.url,
      });
    }
    if (pr.reviewStatus === "CHANGES_REQUESTED") {
      recommendations.push({
        title: `Address requested changes on PR #${pr.number}`,
        reason: `A maintainer requested changes on ${pr.repoFullName}#${pr.number}.`,
        priority: "HIGH",
        linkUrl: pr.url,
      });
    }
  }

  for (const issue of params.issues) {
    if (issue.state === "closed" && issue.personalStatus !== "COMPLETED") {
      recommendations.push({
        title: `Review closed issue #${issue.number} (${issue.repoFullName})`,
        reason: "This assigned issue was closed on GitHub; update your local contribution status.",
        priority: "MEDIUM",
        linkUrl: issue.url,
      });
      continue;
    }

    if (issue.state === "open" && issue.lastActivityAt) {
      const daysIdle = Math.floor(
        (now - new Date(issue.lastActivityAt).getTime()) / (1000 * 60 * 60 * 24)
      );
      if (daysIdle >= thresholdDays) {
        recommendations.push({
          title: `Follow up on stale issue #${issue.number} (${daysIdle}d idle)`,
          reason: `No activity for ${daysIdle} days in ${issue.repoFullName}.`,
          priority: "MEDIUM",
          linkUrl: issue.url,
        });
      }
    }
  }

  return recommendations.slice(0, 8);
}

export async function generateAssistantReply(params: {
  prompt: string;
  contextSummary: string;
}): Promise<{ reply: string; source: "llm" | "deterministic" }> {
  const llmReply = await callConfiguredLLM(
    `You are ContribFlow AI, an open-source contribution assistant. Use the user's real database context below. Never fabricate GitHub events or claim tests/code were verified unless explicitly stated in the context.\n\nContext:\n${params.contextSummary}`,
    params.prompt
  );

  if (llmReply) {
    return { reply: llmReply, source: "llm" };
  }

  return {
    reply: `AI API key is not configured, so I am using ContribFlow's deterministic local analyzer.\n\nBased on your current workspace:\n${params.contextSummary}\n\nSuggested focus:\n1. Prioritize open PRs with failing CI or requested changes.\n2. Advance assigned issues that have been idle the longest.\n3. Configure AI_API_KEY in .env to enable deep LLM-powered code & review analysis.`,
    source: "deterministic",
  };
}
