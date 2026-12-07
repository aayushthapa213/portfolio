/**
 * zod schema and cross-checks for the content model.
 * Scripts and tests only: browser code must not import this file (enforced by ESLint).
 */
import { z } from 'zod';
import { CHAPTER_IDS, EVIDENCE_LABELS, PROJECT_STATUSES, TODO, type Content } from './types.ts';

const approved = <T extends z.ZodType>(value: T) =>
  z.union([z.literal(TODO), z.object({ value, verified: z.literal(true) }).strict()]);

const text = z.string().min(1).refine((s) => !/\bTODO\b/.test(s), 'an approved value must not be a TODO note');
const https = z.url({ protocol: /^https$/ });
const media = z
  .object({ src: text, alt: text, width: z.number().int().positive(), height: z.number().int().positive() })
  .strict();
const t = approved(text);
const list = approved(z.array(text).min(1));

const profile = z
  .object({
    name: t,
    headline: t,
    summary: t,
    location: t,
    origin: t,
    interests: list,
    approach: t,
    values: t,
    direction: t,
    certificates: list,
    portrait: approved(media),
    github: approved(https),
    linkedin: approved(https),
    email: approved(z.email()),
    resumePdf: approved(z.union([https, z.string().regex(/^\/[^/].*\.pdf$/)])),
  })
  .strict();

const education = z.object({ id: text, qualification: t, institution: t, place: t, start: t, end: t }).strict();
const repoLink = z.object({ name: text, url: https }).strict();

const project = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    name: t,
    status: approved(z.enum(PROJECT_STATUSES)),
    summary: t,
    contribution: t,
    stack: list,
    media: approved(z.array(media).min(1)),
    repo: approved(
      z
        .object({
          visibility: z.enum(['public', 'private']),
          url: https.optional(),
          links: z.array(repoLink).min(1).optional(),
        })
        .strict(),
    ),
    liveUrl: approved(https),
    problem: t,
    implementation: t,
    architecture: t,
    decisions: t,
    tradeoffs: t,
    limitations: t,
    nextSteps: t,
  })
  .strict();

const skill = z
  .object({ name: text, evidence: z.enum(EVIDENCE_LABELS), projects: z.array(z.string()), verified: z.literal(true) })
  .strict();

const chapter = z.object({ id: z.enum(CHAPTER_IDS), label: text, title: text, purpose: text }).strict();

export const contentSchema = z
  .object({
    profile,
    education: z.array(education),
    skills: z.array(skill),
    projects: z.array(project),
    chapters: z.array(chapter),
  })
  .strict();

/** Schema plus cross-file rules. Returns a list of problems; empty means valid. TODO fields are valid. */
export function validateContent(raw: unknown): string[] {
  const parsed = contentSchema.safeParse(raw);
  if (!parsed.success) return parsed.error.issues.map((i) => `schema: ${i.path.join('.')}: ${i.message}`);
  const c: Content = parsed.data;
  const errs: string[] = [];

  if (c.profile.name === TODO) errs.push('profile.name must be approved');
  if (c.chapters.map((x) => x.id).join() !== CHAPTER_IDS.join())
    errs.push(`chapters must be exactly, in order: ${CHAPTER_IDS.join(', ')}`);

  const slugs = new Set(c.projects.map((p) => p.slug));
  if (slugs.size !== c.projects.length) errs.push('duplicate project slug');
  for (const s of c.skills)
    for (const slug of s.projects)
      if (!slugs.has(slug)) errs.push(`skill "${s.name}": evidence slug "${slug}" is not a project`);

  for (const p of c.projects) {
    if (
      p.repo !== TODO &&
      p.repo.value.visibility === 'private' &&
      (p.repo.value.url || p.repo.value.links?.length)
    )
      errs.push(`${p.slug}: private repo must not carry a url`);
    if (p.slug.startsWith('todo-') && p.liveUrl !== TODO) errs.push(`${p.slug}: placeholder must not carry a liveUrl`);
  }
  return errs;
}

/** Number of fields still waiting for owner input. */
export function countTodos(value: unknown): number {
  if (value === TODO) return 1;
  if (value === null || typeof value !== 'object') return 0;
  return Object.values(value).reduce<number>((sum, v) => sum + countTodos(v), 0);
}
