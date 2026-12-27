/** Reading approved facts. No browser or bundler globals, so the build scripts can load it in Node (select.ts cannot). */
import { TODO, type Approved, type Project, type RepoLink } from './types.ts';

/** The approved value, or null while the field is TODO. */
export function valueOf<T>(field: Approved<T>): T | null {
  return field === TODO ? null : field.value;
}

/** Repository links only for public repositories. */
export function repoLinks(project: Project): RepoLink[] {
  const repo = valueOf(project.repo);
  if (repo?.visibility !== 'public') return [];
  return repo.links ?? (repo.url ? [{ name: 'Repository', url: repo.url }] : []);
}
