import { TODO, type EducationEntry, type Profile } from './types.ts';

/** Fill a field with `{ value, verified: true }` only after the owner approves it. */
export const profile: Profile = {
  name: { value: 'Aayush Thapa', verified: true },
  headline: TODO,
  summary: TODO,
  location: TODO,
  origin: TODO,
  interests: TODO,
  approach: TODO,
  values: TODO,
  direction: TODO,
  certificates: TODO,
  portrait: TODO,
  github: { value: 'https://github.com/aayushthapa213', verified: true },
  linkedin: { value: 'https://www.linkedin.com/in/aayushthapaa/', verified: true },
  email: { value: 'aayushthapaa213@gmail.com', verified: true },
  resumePdf: TODO,
};

export const education: EducationEntry[] = [
  { id: 'education-1', qualification: TODO, institution: TODO, place: TODO, start: TODO, end: TODO },
];
