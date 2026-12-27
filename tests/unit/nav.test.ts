import { describe, expect, it } from 'vitest';
import { chapterHash, parseHash, projectHref, routeAt } from '../../src/utils/nav.ts';

describe('hash routes', () => {
  it('parses the scheme', () => {
    expect(parseHash('')).toEqual({ view: 'home' });
    expect(parseHash('#projects')).toEqual({ view: 'projects', slug: null });
    expect(parseHash('#projects/buildmypc')).toEqual({ view: 'projects', slug: 'buildmypc' });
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

describe('routeAt', () => {
  it('opens a case study from its own address, with or without the last slash, and from the older hash', () => {
    const study = { view: 'projects', slug: 'buildmypc' };
    for (const address of [projectHref('buildmypc'), '/projects/buildmypc', '/projects/buildmypc/index.html', '/#projects/buildmypc'])
      expect(routeAt(address), address).toEqual(study);
    expect(projectHref('buildmypc')).toBe('/projects/buildmypc/');
  });

  it('says a mistyped project, or any other path, is not here; a chosen view wins over the path', () => {
    for (const address of ['/projects/buildmypcc/', '/projects/buildmypc/more/', '/some/old/page']) expect(routeAt(address), address).toEqual({ view: 'missing' });
    expect(routeAt('/')).toEqual({ view: 'home' });
    expect(routeAt('/projects/buildmypc/#contact')).toEqual({ view: 'contact' });
  });
});
