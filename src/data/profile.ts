import { TODO, type EducationEntry, type Profile } from './types.ts';

/** Fill a field with `{ value, verified: true }` only after the owner approves it. */
export const profile: Profile = {
  name: { value: 'Aayush Thapa', verified: true },
  // source: https://aayush04.com.np/cv (owner's published portfolio), fetched 2026-12-07
  // The site's one title: the landing and the résumé both read it here.
  headline: { value: 'Full-stack developer building AI-powered apps', verified: true },
  summary: {
    value:
      'Full-stack developer and final-semester BCA student in Kathmandu. I build web apps with React, Next.js and Node, and I use AI agents to design, code and ship faster.',
    verified: true,
  },
  location: { value: 'Kathmandu, Nepal', verified: true },
  // derived only from the published education list (Lamjung school up to grade 5, then Kathmandu Valley schools)
  origin: { value: 'Schooled in Lamjung up to grade 5, then in the Kathmandu Valley.', verified: true },
  interests: {
    value: ['Football (right back)', 'Cricket', 'Singing at school programs', 'Riding', 'Video editing', 'Chess', 'Swimming', 'Travel', 'Films'],
    verified: true,
  },
  approach: { value: 'I use AI agents to build faster, and I make the decisions.', verified: true },
  values: TODO,
  // Published on the live site and its résumé page.
  direction: { value: 'Open to AI engineering and development roles', verified: true },
  certificates: TODO,
  portrait: TODO,
  github: { value: 'https://github.com/aayushthapa213', verified: true },
  linkedin: { value: 'https://www.linkedin.com/in/aayushthapaa/', verified: true },
  email: { value: 'aayushthapaa213@gmail.com', verified: true },
  // Printed from the site's own résumé page: npm run resume:pdf. tests/unit/resume-pdf.test.tsx fails when it is out of date.
  resumePdf: { value: '/Aayush-Thapa-Resume.pdf', verified: true },
};

export const education: EducationEntry[] = [
  {
    id: 'bca',
    qualification: { value: 'Bachelor in Computer Application (BCA)', verified: true },
    institution: { value: 'Divya Gyan College', verified: true },
    place: { value: 'Putalisadak, Kathmandu', verified: true },
    start: { value: '2022', verified: true },
    end: { value: 'Now (final semester)', verified: true },
  },
  {
    id: 'plus-two',
    qualification: { value: '+2 Science', verified: true },
    institution: { value: 'Sainik Awasiya Mahavidyalaya', verified: true },
    place: { value: 'Bhaktapur', verified: true },
    start: { value: '2020', verified: true },
    end: { value: '2022', verified: true },
  },
  {
    id: 'see',
    qualification: { value: 'Up to grade 10 (SEE)', verified: true },
    institution: { value: "Little Angels' School", verified: true },
    place: { value: 'Hattiban, Lalitpur', verified: true },
    start: { value: '2016', verified: true },
    end: { value: '2020', verified: true },
  },
  {
    id: 'primary',
    qualification: { value: 'Up to grade 5', verified: true },
    institution: { value: 'Manakamana English Boarding School', verified: true },
    place: { value: 'Lamjung', verified: true },
    start: TODO,
    end: TODO,
  },
];
