import { describe, expect, it } from 'vitest';
import { chapterHash, parseHash, projectHash } from '../../src/utils/nav.ts';

describe('hash routes', () => {
  it('parses the scheme', () => {
    expect(parseHash('')).toEqual({ view: 'home' });
    expect(parseHash('#projects')).toEqual({ view: 'projects', slug: null });
    expect(parseHash(projectHash('buildmypc'))).toEqual({ view: 'projects', slug: 'buildmypc' });
    expect(parseHash('#skills')).toEqual({ view: 'skills' });
    expect(parseHash('#chapters')).toEqual({ view: 'chapters', chapter: null });
    expect(parseHash(chapterHash('craft'))).toEqual({ view: 'chapters', chapter: 'craft' });
    expect(parseHash('#resume')).toEqual({ view: 'resume', print: false });
    expect(parseHash('#resume/print')).toEqual({ view: 'resume', print: true });
    expect(parseHash('#contact')).toEqual({ view: 'contact' });
  });

  it('falls back safely on unknown or hostile input', () => {
    expect(parseHash('#nope')).toEqual({ view: 'home' });
    expect(parseHash('#chapters/99')).toEqual({ view: 'chapters', chapter: null });
    expect(parseHash('#projects/"]<x>')).toEqual({ view: 'projects', slug: null });
  });
});
