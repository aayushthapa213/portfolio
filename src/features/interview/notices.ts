import type { Notice } from './session.ts';

/** Every notice says what happened and what to do next; none is a dead end. */
export const NOTICES: Record<Notice, { title: string; text: string; action?: 'retry' | 'type' }> = {
  'mic-blocked': { title: 'Microphone is blocked', text: "Allow the microphone in your browser's address bar, then try again. Or type your question.", action: 'retry' },
  'no-speech': { title: 'This browser cannot hear you yet', text: 'Speech to text works in Chrome, Edge and Safari. Type your question instead.', action: 'type' },
  limit: { title: "Let's keep going by text", text: 'That was your last voice question for this visit. Type below and I will answer in captions.', action: 'type' },
  budget: { title: 'My voice is resting for today', text: 'The free voice allowance is used up. Keep going by text, or tap a topic.', action: 'type' },
  offline: { title: 'I cannot reach my brain', text: 'I am answering from my notes for now. The common questions still work.' },
  error: { title: 'Something went wrong', text: 'Try again, or pick a topic below.', action: 'type' },
  unheard: { title: 'I did not catch that', text: 'Tap the mic and try again, or type your question.', action: 'retry' },
};
