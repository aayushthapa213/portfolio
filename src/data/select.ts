/** Read helpers. UI code reads owner content through these, so unapproved data cannot leak into links. */
import { TODO, type Approved, type EvidenceLabel, type Project, type RepoLink, type Skill } from './types.ts';

/** TODO fields are visible to the owner in development and with ?drafts, never by default in production. */
export function isShown(field: Approved<unknown>): boolean {
  if (field !== TODO) return true;
  const drafts = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('drafts');
  return !import.meta.env.PROD || drafts;
}

/** The approved value, or null while the field is TODO. */
export function valueOf<T>(field: Approved<T>): T | null {
  return field === TODO ? null : field.value;
}

/** The approved text, or the visible TODO literal. */
export const textOf = (field: Approved<string>): string => (isShown(field) ? (valueOf(field) ?? TODO) : '');

/** A repository link only for a public repository. */
export function repoUrl(project: Project): string | null {
  return repoLinks(project)[0]?.url ?? null;
}

/** Repository links only for public repositories. */
export function repoLinks(project: Project): RepoLink[] {
  const repo = valueOf(project.repo);
  if (repo?.visibility !== 'public') return [];
  return repo.links ?? (repo.url ? [{ name: 'Repository', url: repo.url }] : []);
}

export const findProject = (projects: readonly Project[], slug: string): Project | undefined =>
  projects.find((p) => p.slug === slug);

export const skillsByEvidence = (skills: readonly Skill[], label: EvidenceLabel): Skill[] =>
  skills.filter((s) => s.evidence === label);
