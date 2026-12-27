import { describe, expect, it } from 'vitest';
import { ANSWERS } from '../../src/features/interview/brain/answers.ts';
import { journey } from '../../src/features/interview/brain/journey.ts';
import { AAYUSH_FACTS, sentenceGate } from '../../worker/aayush.ts';

const gate = (sentence: string) => {
  const g = sentenceGate();
  return g.push(`${sentence} `) + g.end();
};
const sentences = (text: string) => text.split(/(?<=[.!?]["”]?)\s+|\n+/).filter(Boolean);

describe('age, years of experience, salary and family never get out', () => {
  it.each([
    'I am 20 years old.',
    'I’m 20.',
    'I am twenty two.',
    'I turned 25 last year.',
    'I am in my early twenties.',
    'My age is 20.',
    'I was born in 2020.',
    'I have 5 years of experience.',
    'I have five years’ experience.',
    'I bring over two years of professional experience.',
    'I have 3+ years in software development.',
    'My experience spans six years.',
    'I have been coding for five years.',
    'I have been a developer for 5 years.',
    'I’ve worked as a developer for three years.',
    'I started coding 5 years ago.',
    'I’ve spent 5 years building web apps.',
    'I have been developing software since about five years ago.',
    'For about five years now.',
    '5 years.',
    'I’ve been building websites for over 3 years.',
    'My salary is 25 thousand.',
    'I earn 40000 rupees a month.',
    'I get paid well.',
    'I have two brothers.',
    'I have a younger sister.',
    'My dad taught me to code.',
    'My mom is a teacher.',
    'I am married.',
    'I am an only child.',
    'We are a family of five.',
  ])('refuses: %s', (sentence) => expect(gate(sentence)).toBe(''));

  it.each([
    'I lived in Lamjung until grade 5.',
    'I made videos for about six months.',
    'I started BCA in 2022.',
    'I did +2 Science from 2020 to 2022.',
    'I finished SEE in 2020, having started in 2016.',
    'Since January 2026 I have been Student Coordinator.',
    'I have experience with React and Node.js.',
    'I make the decisions.',
    'I studied science for two years.',
    'I worked on videos for about six months.',
    'I am one of the two people who built it.',
    'A build can be shared as a link, and a price can be years old.',
    'The API can take up to 40 seconds to wake.',
  ])('keeps: %s', (sentence) => expect(gate(sentence)).toBe(sentence));

  // The regression net: nothing approved may start being refused. A long line is cut at the spoken limit, so go by sentence.
  it.each([...ANSWERS.map((a) => a.text), ...journey.map((e) => JSON.stringify(e)), AAYUSH_FACTS].flatMap(sentences))(
    'keeps approved text: %s',
    (sentence) => expect(gate(sentence)).not.toBe(''),
  );
});
