/** The story cards of Chapter 01. They read the same data, through the same components, as the 2D views. */
import { Value } from '../components/accessibility/Value.tsx';
import { content } from '../data/content.ts';
import { EducationTimeline } from '../features/skills/Background.tsx';
import type { CardId } from './cameraStops.ts';

const { profile } = content;

export const CARDS: Record<CardId, { button: string; title: string; body: () => React.ReactNode }> = {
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
};
