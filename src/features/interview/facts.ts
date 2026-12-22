/**
 * What the landing may say and show. Everything comes from the verified fields in src/data (read through valueOf, so a
 * field that is still TODO simply is not here). Statuses are never passed on. Nothing about his own contribution is
 * written: the "What I did" slot stays empty until approved text exists.
 */
import { content } from '../../data/content.ts';
import { valueOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import type { ProjectSlug, Topic } from './contract.ts';

export const TITLE = 'Full-stack developer building AI-powered apps';
export const ROLE = 'Open to AI engineering and development roles';
export const LABEL = 'AI version of Aayush';
export const GREETING = "Hi, I'm Aayush. Ask me anything.";
export const PRIVACY = "This is an AI. Your browser's speech service hears the mic. Don't share private details.";

/** The four projects the stage shows, in this order. */
export const STAGE_SLUGS: readonly ProjectSlug[] = ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker'];
export const isStageSlug = (s: string): s is ProjectSlug => (STAGE_SLUGS as readonly string[]).includes(s);

export interface StageProject {
  slug: ProjectSlug;
  name: string;
  summary: string;
  stack: string[];
  url: string | null;
  /** The one line he says (and shows as a caption) when this project opens. */
  line: string;
  /** Slot for approved text about his own part. Always null for now: it is never invented. */
  did: string | null;
  /** Demo screenshots by convention (Track B supplies them); the page shows a designed frame while one is missing. */
  image: { wide: string; narrow: string };
  video: string | null;
}

const text = (p: Project, k: 'name' | 'summary') => valueOf(p[k]) ?? '';

/** The only project with a caveat: the brief says so, and it is the one honest thing to add. */
const CAVEAT: Partial<Record<ProjectSlug, string>> = { 'shopit-nepal': ' This is a personal rebuild, not the official site.' };

export function stageProjects(): StageProject[] {
  return STAGE_SLUGS.flatMap((slug) => {
    const p = content.projects.find((x) => x.slug === slug);
    if (!p) return [];
    const name = text(p, 'name');
    const summary = text(p, 'summary');
    return [
      {
        slug,
        name,
        summary,
        stack: (valueOf(p.stack) ?? []).slice(0, 5),
        url: valueOf(p.liveUrl),
        line: `${name}. ${summary}${CAVEAT[slug] ?? ''}`,
        did: null,
        image: { wide: `/images/demo/${slug}-1440.webp`, narrow: `/images/demo/${slug}-390.webp` },
        video: null,
      },
    ];
  });
}

export interface SkillGroup {
  title: string;
  skills: { name: string; evidence: string; projects: { slug: string; name: string; stage: boolean }[] }[];
}

const GROUPS: { title: string; match: RegExp }[] = [
  { title: 'Frontend', match: /React|Next\.js|Tailwind|Zustand/i },
  { title: 'Backend and cloud', match: /Node|PostgreSQL|Cloudflare|Streamlit/i },
  { title: 'AI and data', match: /Python|scikit|TensorFlow|Face Recognition|OCR/i },
  { title: '3D', match: /Three\.js/i },
];

/** Each skill under one group, with the projects that prove it. No percentages, no bars. */
export function skillGroups(): SkillGroup[] {
  const name = (slug: string) => {
    const p = content.projects.find((x) => x.slug === slug);
    return p ? (valueOf(p.name) ?? slug) : slug;
  };
  const out: SkillGroup[] = GROUPS.map((g) => ({ title: g.title, skills: [] }));
  for (const s of content.skills) {
    const i = GROUPS.findIndex((g) => g.match.test(s.name));
    out[i < 0 ? 1 : i]!.skills.push({
      name: s.name,
      evidence: s.evidence,
      projects: s.projects.map((slug) => ({ slug, name: name(slug), stage: isStageSlug(slug) })),
    });
  }
  return out.filter((g) => g.skills.length > 0);
}

export interface Milestone {
  id: string;
  title: string;
  where: string;
  /** Empty when the years are not approved. */
  years: string;
}

/** Education, oldest first so the newest is last. BCA reads "2022 to now" until he confirms the end date. */
export function milestones(): Milestone[] {
  return [...content.education]
    .reverse()
    .map((e) => {
      const start = valueOf(e.start);
      const end = valueOf(e.end);
      const years = start ? `${start} to ${end && /^now/i.test(end) ? 'now' : (end ?? '')}`.trim() : '';
      return {
        id: e.id,
        title: valueOf(e.qualification) ?? '',
        where: [valueOf(e.institution), valueOf(e.place)].filter(Boolean).join(', '),
        years: years.endsWith('to') ? '' : years,
      };
    })
    .filter((m) => m.title);
}

export interface ContactInfo {
  email: string | null;
  linkedin: string | null;
  github: string | null;
}
export const contactInfo = (): ContactInfo => ({
  email: valueOf(content.profile.email),
  linkedin: valueOf(content.profile.linkedin),
  github: valueOf(content.profile.github),
});

export const TOPICS: { topic: Topic; label: string }[] = [
  { topic: 'projects', label: 'Projects' },
  { topic: 'skills', label: 'Skills' },
  { topic: 'journey', label: 'Journey' },
  { topic: 'about', label: 'About me' },
];

/** The short line he says for a topic key. Same facts as the stages; no status, no invented contribution. */
export function topicLine(topic: Topic): string {
  switch (topic) {
    case 'projects':
      return 'Here are four things I have built. I will open them one at a time.';
    case 'skills':
      return 'This is what I work with. Each skill points to the projects that prove it.';
    case 'journey':
      return 'I study BCA in Kathmandu, and I am in my final semester. Here is the road so far.';
    case 'contact':
      return 'You can reach me by email, on LinkedIn or on GitHub.';
    case 'about':
      return `I am Aayush, a full-stack developer building AI-powered apps, based in Kathmandu. ${valueOf(content.profile.approach) ?? ''}`.trim();
  }
}
