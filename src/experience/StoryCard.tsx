/** The story cards of the journey. They read the same data, through the same components, as the 2D views. */
import { Value } from '../components/accessibility/Value.tsx';
import { content } from '../data/content.ts';
import { skillsByEvidence, textOf, valueOf } from '../data/select.ts';
import { EVIDENCE_LABELS } from '../data/types.ts';
import { ProjectLink } from '../features/projects/ProjectLink.tsx';
import { EducationTimeline, SkillGroups } from '../features/skills/Background.tsx';
import type { ChapterId } from '../data/types.ts';
import type { CardId } from './cameraStops.ts';
import { FinalePanel } from './FinalePanel.tsx';

const { profile } = content;

/** Which skills of src/data/skills.ts stand at which workshop station. Every skill stands at exactly one. */
export const STATION_SKILLS = {
  web: ['TypeScript & React', 'Next.js & Tailwind CSS', 'Node.js / Express & NestJS', 'PostgreSQL & MongoDB', 'Zustand'],
  data: [
    'Python, Pandas, NumPy & Matplotlib/Seaborn',
    'scikit-learn (TF-IDF, Random Forest)',
    'TensorFlow / Keras (CNN, LSTM) & Statsmodels (ARIMA)',
    'Face Recognition (face_recognition, OpenCV, Flask)',
    'Streamlit',
  ],
  tools: ['Cloudflare Workers & Vercel', 'Three.js / React Three Fiber & Blender Asset Pipeline', 'Browser OCR (Tesseract.js + Canvas)'],
} as const;

/** A station's skills under their evidence labels, each with the projects that show it. */
function StationSkills({ station }: { station: keyof typeof STATION_SKILLS }) {
  const names: readonly string[] = STATION_SKILLS[station];
  const list = content.skills.filter((s) => names.includes(s.name));
  return <SkillGroups list={list} labels={EVIDENCE_LABELS.filter((label) => list.some((s) => s.evidence === label))} />;
}

/** What the data marks as being explored, and the projects whose status is still an experiment or a concept. */
function Explorations() {
  const exploring = skillsByEvidence(content.skills, 'Currently exploring').length > 0;
  const experiments = content.projects.filter((p) => ['Experiment', 'Concept'].includes(valueOf(p.status) ?? ''));
  return (
    <>
      {exploring && <SkillGroups labels={['Currently exploring']} />}
      {experiments.map((p) => (
        <div key={p.slug}>
          <p className="font-medium">{textOf(p.name)}</p>
          <p className="font-mono text-xs text-stone">Status: {textOf(p.status)}</p>
          <p className="mt-2">
            <Value field={p.summary} />
          </p>
          <ProjectLink slug={p.slug} className="link inline-flex min-h-11 items-center">
            Read the case study
          </ProjectLink>
        </div>
      ))}
    </>
  );
}

/** Where a card may send the camera. */
export interface CardNav {
  onChapter: (id: ChapterId) => void;
  onRestart: () => void;
}

interface Card {
  button: string;
  title: string;
  /** Has project links, so it stays under a case study for focus to return to. */
  links?: boolean;
  body: (nav: CardNav) => React.ReactNode;
}

export const CARDS: Record<CardId, Card> = {
  origin: {
    button: 'Read: origin',
    title: 'Origin',
    body: () => (
      <>
        <p>
          <Value field={profile.origin} />
        </p>
        <p className="text-stone">
          <Value field={profile.location} />
        </p>
      </>
    ),
  },
  education: { button: 'Read: education', title: 'Education', body: () => <EducationTimeline /> },
  interests: {
    button: 'Look: interests',
    title: 'Interests',
    body: () => (
      <p>
        <Value field={profile.interests} />
      </p>
    ),
  },
  web: { button: 'Read: web stack', title: 'Web stack', links: true, body: () => <StationSkills station="web" /> },
  data: { button: 'Read: data and ML', title: 'Data and ML', links: true, body: () => <StationSkills station="data" /> },
  tools: {
    button: 'Read: tools and approach',
    title: 'Tools and approach',
    links: true,
    body: () => (
      <>
        <p className="mb-4">
          <Value field={profile.approach} />
        </p>
        <StationSkills station="tools" />
      </>
    ),
  },
  finale: { button: 'Contact and links', title: 'The Meeting Place', body: (nav) => <FinalePanel {...nav} /> },
  explorations: { button: 'Look: experiments', title: 'Experiments', links: true, body: () => <Explorations /> },
};
