// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { projects } from '../../src/data/projects.ts';
import { CHAPTER_IDS } from '../../src/data/types.ts';
import { routeAt } from '../../src/utils/nav.ts';

beforeEach(() => vi.stubGlobal('scrollTo', () => {})); // not implemented by jsdom
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** What a link's words promise, and the view that keeps it. */
const PROMISES: [RegExp, string][] = [
  [/^(open the )?résumé$/i, 'resume'],
  [/^contact/i, 'contact'],
  [/^(projects|all projects|see the projects|explore work)/i, 'projects'],
  [/^skills/i, 'skills'],
  [/^education/i, 'education'],
  [/^(all chapters|previous: |next: )/i, 'chapters'],
  [/explore my world|3d journey/i, 'journey'],
  [/ask me anything|back to the start|^aayush04$/i, 'home'],
];
const PAGES = ['/', '/#projects', ...projects.flatMap((p) => [`/#projects/${p.slug}`, `/projects/${p.slug}/`]), '/#skills', '/#education', '/#contact', '/#resume', '/#chapters', ...CHAPTER_IDS.map((id) => `/#chapters/${id}`), '/some/old/page', '/projects/mistyped/'];

it.each(PAGES)('%s: every internal link goes where its words say', (page) => {
  history.replaceState(null, '', page);
  render(<App />);
  const links = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"], a[href^="/"]')].filter((a) => !a.classList.contains('skip-link') && !a.pathname.endsWith('.pdf'));
  expect(links.length).toBeGreaterThan(0);
  for (const a of links) {
    const words = a.textContent!.trim();
    const hash = a.getAttribute('href')!;
    const route = routeAt(a.pathname + a.hash);
    const { view } = route;
    expect([words, view]).not.toEqual([words, 'missing']);
    const slug = a.dataset.projectLink;
    if (slug) expect([hash, route]).toEqual([`/projects/${slug}/`, { view: 'projects', slug }]);
    // an unknown address falls back to home, so only # may mean home
    if (view === 'home') expect([words, hash]).toEqual([words, expect.stringMatching(/^[#/]$/)]);
    const promised = PROMISES.find(([re]) => re.test(words))?.[1];
    if (promised) expect(`${words}: ${view}`).toBe(`${words}: ${promised}`);
  }
  const footer = [...document.querySelectorAll('footer.site-footer a')].find((a) => a.textContent === 'Résumé');
  if (footer) expect(footer.getAttribute('href')).toBe('#resume');
});
