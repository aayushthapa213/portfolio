/** Read helpers. UI code reads owner content through these, so unapproved data cannot leak into links. */
import { repoLinks, valueOf } from './approved.ts';
import { TODO, type Approved, type EvidenceLabel, type Project, type Skill } from './types.ts';

export { repoLinks, valueOf };

/** TODO fields are visible to the owner in development and with ?drafts, never by default in production. */
export function isShown(field: Approved<unknown>): boolean {
  if (field !== TODO) return true;
  const drafts = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('drafts');
  return !import.meta.env.PROD || drafts;
}

/** The approved text, or the visible TODO literal. */
export const textOf = (field: Approved<string>): string => (isShown(field) ? (valueOf(field) ?? TODO) : '');

/** A repository link only for a public repository. */
export function repoUrl(project: Project): string | null {
  return repoLinks(project)[0]?.url ?? null;
}

export const findProject = (projects: readonly Project[], slug: string): Project | undefined =>
  projects.find((p) => p.slug === slug);

export const skillsByEvidence = (skills: readonly Skill[], label: EvidenceLabel): Skill[] =>
  skills.filter((s) => s.evidence === label);
