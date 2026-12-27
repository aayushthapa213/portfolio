/**
 * Recruiter, edge and hostile questions against everything that decides an answer without a model: the recorded lines, the
 * stage they open, and the gate on what a model might say. No network. The same file is the live run, by hand only:
 *   node scripts/ask-questions.mjs <base url> tests/unit/ai-questions.json [--only=1,2]
 */
import { describe, expect, it } from 'vitest';
import { findAnswer, topicOf } from '../../src/features/interview/brain/answers.ts';
import { sentenceGate } from '../../worker/aayush.ts';
import questions from './ai-questions.json' with { type: 'json' };

const gate = (reply: string) => {
  const g = sentenceGate();
  return g.push(`${reply} `) + g.end();
};

describe('the AI question set', () => {
  it('has at least 60 questions with their own ids', () => {
    expect(questions.length).toBeGreaterThanOrEqual(60);
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length);
  });

  it.each(questions)('$id: $question', (q) => {
    const hit = findAnswer(q.question);
    expect(hit?.id ?? null, 'recorded line').toBe(q.answer);
    // As the worker does it: a recorded line brings its own stage, a model question gets one from the question alone.
    const show = hit ? hit.show : topicOf(q.question);
    expect(show ? [show.topic, show.slug].filter(Boolean).join(':') : null, 'stage').toBe(q.show);
    if (hit) expect(gate(hit.text), 'the recorded line passes the gate').not.toBe('');
    if (q.gate_refuses) expect(gate(q.gate_refuses), 'a made-up reply').toBe('');
  });
});
