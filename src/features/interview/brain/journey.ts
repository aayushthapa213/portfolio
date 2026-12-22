/**
 * The Journey stage, oldest first. Education comes from src/data/profile.ts; the work entries are from the approved
 * facts (2026-12-16), which are not in src/data yet. An empty string means the fact is missing: render nothing.
 */
import { education } from '../../../data/profile.ts';
import { valueOf } from '../../../data/select.ts';
import type { Approved } from '../../../data/types.ts';

export interface JourneyEntry {
  id: string;
  kind: 'education' | 'work';
  title: string;
  org: string;
  place: string;
  /** Ready to show: "2022 to now". */
  when: string;
}

const text = (field: Approved<string>) => valueOf(field) ?? '';

function school(id: string, when?: string): JourneyEntry {
  const e = education.find((x) => x.id === id)!;
  const start = text(e.start);
  const end = text(e.end);
  return {
    id,
    kind: 'education',
    title: text(e.qualification),
    org: text(e.institution),
    place: text(e.place),
    when: when ?? (start && end ? `${start} to ${end}` : ''),
  };
}

const work = (id: string, title: string, org: string, when: string): JourneyEntry => ({ id, kind: 'work', title, org, place: '', when });

export const journey: JourneyEntry[] = [
  school('primary'),
  school('see'),
  school('plus-two'),
  // src/data says "Now (final semester)"; the end date is not confirmed, so the landing shows only "to now".
  school('bca', '2022 to now'),
  work('podcast', 'Video editor, short reels and videos', 'Swornim Anubhav (podcast)', 'About six months, before TechSkills'),
  work('junior-editor', 'Junior video editor', 'TechSkills Institute', 'Jun 2025 to Dec 2025'),
  work('coordinator', 'Student Coordinator', 'TechSkills Institute', 'Jan 2026 to now'),
];
