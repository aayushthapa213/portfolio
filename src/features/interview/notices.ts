import type { Notice } from './session.ts';

/** Every notice says what happened and what to do next. The next step (Talk, the field, the keys) is always right below it. */
export const NOTICES: Record<Notice, { title: string; text: string }> = {
  'mic-blocked': { title: 'Microphone is blocked', text: "Allow the microphone in your browser's address bar, then press Talk again. Or type your question." },
  'no-speech': { title: 'This browser cannot hear you yet', text: 'Speech to text works in Chrome, Edge and Safari. Type your question instead.' },
  'speech-unavailable': { title: 'Speech to text is not available', text: 'Your browser could not reach its speech service. Type your question instead.' },
  limit: { title: "Let's keep going by text", text: 'That was your last voice question for this visit. Type below and I will keep answering.' },
  budget: { title: 'My voice is resting for today', text: 'The free voice allowance is used up. Keep going by text, or tap a topic.' },
  offline: { title: 'I am offline right now, so this answer is from my notes.', text: '' },
  error: { title: 'Something went wrong', text: 'Try again, or pick a topic below.' },
  unheard: { title: 'I did not catch that', text: 'Press Talk and try again, or type your question.' },
};
