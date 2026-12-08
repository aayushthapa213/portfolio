import type { Chapter } from './types.ts';

export const chapters: Chapter[] = [
  { id: 'prologue', label: 'Prologue', title: 'The Entrance', purpose: 'Meet me before setting out.' },
  { id: 'origins', label: 'Chapter 01', title: 'The Valley of Origins & Questions', purpose: 'Background, education roots and interests.' },
  { id: 'craft', label: 'Chapter 02', title: 'The Workshop of Craft & Systems', purpose: 'Education, learning, skills and engineering approach.' },
  { id: 'creations', label: 'Chapter 03', title: 'The Gallery of Creations', purpose: 'Verified projects and technical case studies.' },
  { id: 'unmapped', label: 'Chapter 04', title: 'The Unmapped Chamber', purpose: 'Current experiments and areas being explored.' },
  { id: 'horizon', label: 'Chapter 05', title: 'The Quiet Horizon', purpose: 'Values, interests and future direction.' },
  { id: 'finale', label: 'Finale', title: 'The Meeting Place', purpose: 'Summary, résumé, contact and social links.' },
];

/** Chapters that have a 3D scene so far. The others are read as HTML. */
export const BUILT_3D: readonly Chapter['id'][] = ['prologue', 'origins', 'craft', 'creations', 'unmapped', 'horizon', 'finale'];
