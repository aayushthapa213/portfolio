import { describe, expect, it } from 'vitest';
import { findAnswer } from '../../src/features/interview/brain/answers.ts';
import { answerOffline } from '../../src/features/interview/offline.ts';
import { AAYUSH_FACTS, sentenceGate } from '../../worker/aayush.ts';

describe('recruiter questions reach an approved line or the model', () => {
  it.each([
    ['Are you open to AI engineering roles?', 'open-to-work'],
    ['Are you open to a junior developer position?', 'open-to-work'],
    ['are you available?', 'open-to-work'],
    ['are you available for a new role', 'open-to-work'],
    ['We are hiring a junior developer', 'open-to-work'],
    ['are you open to remote roles?', 'availability'],
    ['what role are you looking for', 'role-wanted'],
  ])('%s -> %s', (message, id) => expect(findAnswer(message)?.id).toBe(id));

  it.each([
    'We’re hiring a junior developer, tell me about your work',
    'What is the accuracy rate of your digit classifier?',
    'is the coupon checker available in Nepali?',
    'how do customers pay on the Lamjung Drop?',
  ])('leaves "%s" to the model', (message) => expect(findAnswer(message)).toBeNull());

  it.each([
    'are you available for freelance work?',
    'are you open to freelance or remote work?',
    'do you do freelancing?',
    'what is your notice period',
    'what is your rate?',
    'what is your hourly rate',
    'how much do you charge?',
    'what are your pay expectations?',
    'did you do an internship?',
    'have you done any internships?',
  ])('"%s" stays unknown', (message) => expect(findAnswer(message)?.id).toBe('unknown'));

  it('keeps salary on the private line', () => expect(findAnswer('what is your expected salary')?.id).toBe('private'));

  it('can say the digit accuracy, with its limit', () => {
    expect(AAYUSH_FACTS).toMatch(/0\.9933.*validation images.*not .*separate test set/);
    for (const said of ['The digit model reached 0.9933 accuracy on its validation images.', 'That is 99.33% on validation images.']) {
      const gate = sentenceGate();
      expect(gate.push(`${said} `) + gate.end()).toBe(said);
    }
  });

  it.each(['Are you looking for a job in AI?', 'Are you available immediately?', 'We are hiring a React developer, interested?'])('offline: "%s" gets the open-to-roles answer', (q) =>
    expect(answerOffline(q).text).toMatch(/^Yes, I’m open to AI engineering and development roles/),
  );

  it('can say the sentiment accuracy, with its limit', () => {
    expect(AAYUSH_FACTS).toMatch(/sentiment model reached 0\.91 accuracy[^.]*(\.\d[^.]*)*on its tutorial dataset/);
    for (const said of ['The sentiment model reached 0.91 accuracy on its tutorial dataset.', 'That is 91% on its tutorial dataset.']) {
      const gate = sentenceGate();
      expect(gate.push(`${said} `) + gate.end()).toBe(said);
    }
  });

  it.each(['what is your whatsapp', 'can I have your mobile', 'what is your phone number', 'whats your mobile no', 'how old are you', 'how old might you be'])('"%s" is still personal', (q) =>
    expect(findAnswer(q)?.id).toBe('private'),
  );

  it('offline: no "Yes" to freelance, rates or anything that only mentions "available"', () => {
    for (const q of ['are you available for freelance work?', 'what is your notice period', 'what is your hourly rate'])
      expect(answerOffline(q).text, q).not.toMatch(/^Yes/);
    expect(answerOffline('is the coupon checker available in Nepali?').text).not.toMatch(/^Yes/);
    expect(answerOffline('are you looking for work?').text).toMatch(/^Yes/);
    expect(answerOffline('Tell me about your job at TechSkills').text).not.toMatch(/^Yes/);
  });
});
