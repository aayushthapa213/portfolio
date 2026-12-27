/**
 * What the landing may say and show. Everything comes from the verified fields in src/data (read through valueOf, so a
 * field that is still TODO simply is not here). Statuses are never passed on. Nothing about his own contribution is
 * written: the "What I did" slot stays empty until approved text exists.
 */
import { journey } from './brain/journey.ts';
import { content } from '../../data/content.ts';
import { valueOf } from '../../data/select.ts';
import type { Project } from '../../data/types.ts';
import type { ProjectSlug, Topic } from './contract.ts';
import type { Clip } from './stages/clip.ts';

export const TITLE = valueOf(content.profile.headline) ?? '';
export const ROLE = 'Open to AI engineering and development roles';
export const LABEL = 'AI version of Aayush';
export const GREETING = "Hi, I'm Aayush. Ask me anything.";
export const PRIVACY = "This is an AI. Your browser's speech service hears the mic, and Cloudflare AI answers. Cloudflare counts visits, without cookies. Don't share private details.";
/** The same promise in fewer words, while a stage needs the room. */
export const PRIVACY_SHORT = "This is an AI. Your browser's speech service hears the mic, and Cloudflare AI answers. Cloudflare counts visits, without cookies.";

/** The four projects the stage shows, in this order. */
export const STAGE_SLUGS: readonly ProjectSlug[] = ['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker'];
export const isStageSlug = (s: string): s is ProjectSlug => (STAGE_SLUGS as readonly string[]).includes(s);

/** A real screenshot, 1440x900. This site has one too, but no place on its own stage. */
export const shotOf = (slug: string) => (isStageSlug(slug) || slug === 'this-portfolio' ? `${import.meta.env.BASE_URL}images/demos/${slug}-desktop.webp` : null);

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
  /** A real screenshot, 1440x900. The wide one is used on phones too: it shows the whole page, not only its menu. */
  image: string;
  /** A short muted recording of the public site (public/videos/demos). The picture above is its poster. */
  video: Clip | null;
}

const text = (p: Project, k: 'name' | 'summary') => valueOf(p[k]) ?? '';

/** Said again at the top of the case study, above the picture. Its summary carries the same words everywhere else. */
export const CAVEAT: Partial<Record<ProjectSlug, string>> = { 'shopit-nepal': 'This is a personal rebuild, not the official site.' };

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
        line: `${name}. ${summary}`,
        did: null,
        image: `/images/demos/${slug}-desktop.webp`,
        video: { wide: `/videos/demos/${slug}-desktop.mp4`, small: `/videos/demos/${slug}-phone.mp4` },
      },
    ];
  });
}

export interface SkillGroup {
  title: string;
  skills: { name: string; evidence: string; projects: { slug: string; name: string; stage: boolean }[] }[];
}

const GROUPS: { title: string; match: RegExp }[] = [
  { title: 'Frontend', match: /^(TypeScript|React|Next\.js|Tailwind CSS|Zustand)$/ },
  { title: 'Backend and cloud', match: /^(Node\.js|Express|NestJS|PostgreSQL|MongoDB|Cloudflare Workers|Flask|Streamlit)$/ },
  { title: 'AI and data', match: /^(Workers AI|Python|Pandas|scikit-learn|TensorFlow \/ Keras|Statsmodels|Tesseract\.js|face_recognition|OpenCV)$/ },
  { title: '3D', match: /^(Three\.js|React Three Fiber)$/ },
];

/** How many skills a closed group shows. */
const STRONGEST = 2;
/** The strongest first: built with before practised with, then by how many projects prove it. */
export const strongest = (g: SkillGroup) =>
  [...g.skills].sort((a, b) => Number(b.evidence === 'Built with') - Number(a.evidence === 'Built with') || b.projects.length - a.projects.length).slice(0, STRONGEST);

/** At most three projects behind those skills, taken in turn so every skill shown has one. The open group lists them all. */
export function proofsOf(skills: SkillGroup['skills']): SkillGroup['skills'][number]['projects'] {
  const out = new Map<string, SkillGroup['skills'][number]['projects'][number]>();
  for (let i = 0; i < 8; i++)
    for (const s of skills) {
      const p = s.projects[i];
      if (p && out.size < 3) out.set(p.slug, p);
    }
  return [...out.values()];
}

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
  kind: 'education' | 'work';
}

/**
 * The landing's road, newest first, so work comes before study. Grade 5 is left to the data and the Education page.
 * The stage and the spoken lines both walk this list, so the highlight follows the voice. An empty fact renders as nothing.
 */
export function milestones(): Milestone[] {
  return journey.filter((e) => e.title && e.id !== 'primary').reverse().map((e) => ({ id: e.id, title: e.title, where: [e.org, e.place].filter(Boolean).join(', '), years: e.when, kind: e.kind }));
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
