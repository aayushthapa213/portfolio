/** Content model. Types and constants only: safe for browser code (no zod). */
export const TODO = 'TODO — OWNER INPUT REQUIRED';
export type Todo = typeof TODO;

/** Every owner-supplied field is either approved by the owner or visibly TODO. */
export type Approved<T> = { value: T; verified: true } | Todo;

export interface Media {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface Profile {
  name: Approved<string>;
  headline: Approved<string>;
  summary: Approved<string>;
  location: Approved<string>;
  origin: Approved<string>;
  interests: Approved<string[]>;
  approach: Approved<string>;
  values: Approved<string>;
  direction: Approved<string>;
  certificates: Approved<string[]>;
  portrait: Approved<Media>;
  github: Approved<string>;
  linkedin: Approved<string>;
  email: Approved<string>;
  /** Path under public/ or an https URL. */
  resumePdf: Approved<string>;
}

export interface EducationEntry {
  id: string;
  qualification: Approved<string>;
  institution: Approved<string>;
  place: Approved<string>;
  start: Approved<string>;
  end: Approved<string>;
}

export interface RepoLink {
  name: string;
  url: string;
}

export const PROJECT_STATUSES = ['Completed', 'Prototype', 'Experiment', 'Concept'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface Project {
  slug: string;
  name: Approved<string>;
  status: Approved<ProjectStatus>;
  /** One sentence: problem or purpose. */
  summary: Approved<string>;
  contribution: Approved<string>;
  stack: Approved<string[]>;
  media: Approved<Media[]>;
  /** Private repositories never carry URLs. A grouped project may link multiple public repositories. */
  repo: Approved<{ visibility: 'public' | 'private'; url?: string; links?: RepoLink[] }>;
  /** Only for a deployment that works. */
  liveUrl: Approved<string>;
  problem: Approved<string>;
  implementation: Approved<string>;
  architecture: Approved<string>;
  decisions: Approved<string>;
  tradeoffs: Approved<string>;
  limitations: Approved<string>;
  nextSteps: Approved<string>;
}

export const EVIDENCE_LABELS = ['Built with', 'Practised with', 'Currently exploring'] as const;
export type EvidenceLabel = (typeof EVIDENCE_LABELS)[number];

export interface Skill {
  name: string;
  evidence: EvidenceLabel;
  /** Project slugs that prove it: each one's stack lists this name. */
  projects: string[];
  verified: true;
}

export const CHAPTER_IDS = ['prologue', 'origins', 'craft', 'creations', 'unmapped', 'horizon', 'finale'] as const;
export type ChapterId = (typeof CHAPTER_IDS)[number];

export interface Chapter {
  id: ChapterId;
  /** "Prologue", "Chapter 01" … "Finale". */
  label: string;
  title: string;
  purpose: string;
}

export interface Content {
  profile: Profile;
  education: EducationEntry[];
  skills: Skill[];
  projects: Project[];
  chapters: Chapter[];
}
