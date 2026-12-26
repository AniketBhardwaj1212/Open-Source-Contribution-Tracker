export interface ForkRepository {
  id: string;
  fullName: string;
  description: string | null;
  owner: string;
  name: string;
  url: string;
  language: string | null;
  starsCount: number;
  forksCount: number;
  isFork: boolean;
  isPrivate: boolean;
  isOwned: boolean;
  parentFullName: string | null;
  parentUrl: string | null;
  sourceFullName: string | null;
  sourceUrl: string | null;
  githubUpdatedAt: Date | string | null;
}

export interface ForkFilters {
  search: string;
  language: string;
  sort: "updated" | "name" | "stars";
}

export function isPublicOwnedFork(
  repository: { fork?: boolean; private?: boolean; visibility?: string | null; owner?: { login?: string | null } | null },
  authenticatedLogin: string,
): boolean {
  return repository.fork === true &&
    repository.private === false &&
    repository.visibility === "public" &&
    repository.owner?.login?.toLowerCase() === authenticatedLogin.toLowerCase();
}

export function filterAndSortForks(
  repositories: ForkRepository[],
  filters: ForkFilters,
): ForkRepository[] {
  const query = filters.search.trim().toLowerCase();
  const filtered = repositories.filter((repository) => {
    const matchesSearch = !query || repository.name.toLowerCase().includes(query) ||
      repository.fullName.toLowerCase().includes(query) ||
      (repository.description ?? "").toLowerCase().includes(query);
    const matchesLanguage = filters.language === "ALL" || (repository.language ?? "Other") === filters.language;
    return repository.isOwned && repository.isFork && !repository.isPrivate && matchesSearch && matchesLanguage;
  });

  return filtered.sort((a, b) => {
    if (filters.sort === "name") return a.fullName.localeCompare(b.fullName);
    if (filters.sort === "stars") return b.starsCount - a.starsCount || a.fullName.localeCompare(b.fullName);
    return new Date(b.githubUpdatedAt ?? 0).getTime() - new Date(a.githubUpdatedAt ?? 0).getTime();
  });
}
