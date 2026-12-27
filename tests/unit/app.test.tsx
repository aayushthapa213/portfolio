// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { connectNavigation } from '../../src/app/navBridge.ts';
import { content } from '../../src/data/content.ts';
import { uiStore } from '../../src/stores/uiStore.ts';
import { closeProject, closeWorld, openProject, openWorld } from '../../src/utils/nav.ts';

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {}); // not implemented by jsdom
  history.replaceState(null, '', '/');
  uiStore.setState({ menuOpen: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const h1s = () => screen.getAllByRole('heading', { level: 1 });
const go = (hash: string) => {
  history.replaceState(null, '', hash);
  render(<App />);
};

describe('shell', () => {
  it('shows the name and the five fast-lane destinations', () => {
    go('#projects');
    expect(h1s().map((h) => h.textContent)).toEqual(['My projects']);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Projects', '#projects'],
      ['Skills', '#skills'],
      ['Education', '#education'],
      ['Contact', '#contact'],
      ['Résumé', '#resume'],
    ]);
    });

  it('home is the interview: one h1, the short header and a quiet Explore my world link to #journey', () => {
    go('#');
    expect(h1s().map((h) => h.textContent)).toEqual(["Hi, I'm Aayush. Ask me anything."]);
    const links = within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Projects', 'Résumé', 'Contact']);
    const world = screen.getByRole('link', { name: 'Explore my world' });
    expect(world.getAttribute('href')).toBe('#journey');
    expect(world.hasAttribute('data-enter-world')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Talk to me' })).toBeNull();
  });

  it.each(['#projects', '#resume', '#contact', '#skills'])('%s leaves the robot, sound and quality to the world and links to the AI', (hash) => {
    go(hash);
    expect(screen.queryByRole('button', { name: /Talk to me|^Sound/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Quality' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Ask me anything' }).getAttribute('href')).toBe('#');
  });

  it('a first tap works in the same frame the keys appear', () => {
    go('#');
    act(() => screen.getByRole('button', { name: 'Projects' }).click());
    expect(document.querySelector('.iv')?.getAttribute('data-mode')).toBe('stage');
  });

  it('Close brings back the Skills topic a case study was opened from, with focus on its link', async () => {
    const user = userEvent.setup();
    go('#');
    await user.click(screen.getByRole('button', { name: 'Skills' }));
    await user.click(await screen.findByRole('button', { name: /AI and data/ }));
    await user.click((await screen.findAllByRole('link', { name: 'Face-Recognition Attendance System' }))[0]!);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(document.activeElement?.getAttribute('data-project-link')).toBe('face-attendance-prototype'));
    expect(location.hash).toBe('');
    expect(screen.getByRole('button', { name: /AI and data/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it.each([
    ['#', 'Aayush Thapa | Full-stack developer building AI-powered apps'], ['#projects', 'Projects | Aayush Thapa'], ['#resume', 'Résumé | Aayush Thapa'],
    ['#contact', 'Contact | Aayush Thapa'], ['#projects/this-portfolio', 'This portfolio | Aayush Thapa'], ['/projects/this-portfolio/', 'This portfolio | Aayush Thapa'],
  ])('%s has its own browser title', (hash, title) => {
    go(hash);
    expect(document.title).toBe(title);
  });

  it('counts the live projects and links each to its site; email comes first on Contact', () => {
    go('#projects');
    expect(screen.getByRole('main').textContent).toContain('Five of them are live.');
    expect(screen.getAllByRole('link', { name: /^Visit site/ })).toHaveLength(5);
    cleanup();
    go('#contact');
    expect(within(screen.getByRole('main')).getAllByRole('term').map((t) => t.textContent)).toEqual(['Email', 'LinkedIn', 'GitHub', 'Résumé']);
  });

  it('says ShopIt is a personal rebuild in the list, the case study and the résumé', async () => {
    const words = /a personal rebuild, not the official site/i;
    go('#projects');
    expect(screen.getByRole('main').textContent).toMatch(words);
    cleanup();
    go('#resume');
    expect(screen.getByRole('main').textContent).toMatch(words);
    cleanup();
    go('#projects/shopit-nepal');
    expect((await screen.findByRole('dialog')).textContent).toMatch(words);
  });

  it('opens a case study and closes it with Esc, returning focus to the trigger', async () => {
    const user = userEvent.setup();
    go('#projects');
    const trigger = screen.getByRole('link', { name: /Open case study.*buildmypc/ });
    await user.click(trigger);
    const dialog = await screen.findByRole('dialog');
    expect(location.pathname + location.hash).toBe('/projects/buildmypc/');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-labelledby')).toBe('case-study-title');
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(dialog.textContent).toContain('Private repository');

    await user.tab({ shift: true });
    expect(dialog.contains(document.activeElement)).toBe(true);

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(location.hash).toBe('#projects');
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps the page the case study was opened from underneath it', async () => {
    const user = userEvent.setup();
    go('#projects');
    const trigger = screen.getByRole('link', { name: /Open case study.*lamjung-drop/ });
    await user.click(trigger);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(h1s()[0]!.textContent).toBe('My projects');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(location.hash).toBe('#projects');
    expect(document.activeElement).toBe(trigger);
  });

  it.each(['/#projects/lamjung-drop', '/projects/lamjung-drop/', '/projects/lamjung-drop'])('opens the case study at %s and closes back to the grid', async (address) => {
    const user = userEvent.setup();
    go(address);
    expect(screen.getByRole('dialog')).toBeTruthy();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement?.getAttribute('data-project-link')).toBe('lamjung-drop');
    expect(location.pathname + location.hash).toBe('/#projects');
  });

  it('goes home from a case study opened by its own address, and into the world and out again', async () => {
    go('/projects/lamjung-drop/?lite=1');
    // The page underneath cannot be clicked, but its way home must already leave the case study's address.
    expect(document.querySelector('.site-mark')!.getAttribute('href')).toBe('/?lite=1');
    act(() => closeProject());
    expect(screen.getByRole('link', { name: /Back to the start/ }).getAttribute('href')).toBe('#');
    expect(location.pathname + location.search + location.hash).toBe('/?lite=1#projects');
    act(() => openWorld());
    expect(location.pathname + location.search + location.hash).toBe('/?lite=1#journey');
    act(() => closeWorld());
    await waitFor(() => expect(location.hash).toBe('#projects'));
    expect(h1s()[0]!.textContent).toBe('My projects');
    // Straight from the case study's address into the world, with no entry of ours to go back to.
    act(() => history.replaceState(null, '', '/projects/lamjung-drop/?lite=1#journey'));
    act(() => closeWorld());
    expect(location.pathname + location.search + location.hash).toBe('/?lite=1');
  });

  it('keeps the query under an open case study', () => {
    go('/?world=1#projects');
    act(() => openProject('buildmypc'));
    expect(location.pathname + location.search).toBe('/projects/buildmypc/?world=1');
  });

  it('gives the open case study its own canonical address, and the home page its own again', () => {
    const link = Object.assign(document.createElement('link'), { rel: 'canonical', href: 'https://aayush04.com.np/' });
    document.head.append(link);
    go('/projects/buildmypc/');
    expect(link.href).toBe('https://aayush04.com.np/projects/buildmypc/');
    act(() => closeProject());
    expect(link.href).toBe('https://aayush04.com.np/');
    link.remove();
  });

  it('says a mistyped project is not here', () => {
    go('/projects/buildmypcc/');
    expect(h1s().map((h) => h.textContent)).toEqual(['There is no page here']);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('links all public repositories in the ML experiments case study', () => {
    go('#projects/ml-data-experiments');
    const dialog = screen.getByRole('dialog');
    const links = within(dialog).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://github.com/aayushthapa213/Sentiment_Analysis',
      'https://github.com/aayushthapa213/TimeSeries-Forecasting-ARIMA-LSTM',
      'https://github.com/aayushthapa213/Handwritten-Letter-Classifier',
    ]);
  });

  it('closes the mobile menu on Esc and returns focus to its button', async () => {
    const user = userEvent.setup();
    go('#projects');
    const button = screen.getByRole('button', { name: 'Menu' });
    await user.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    await user.keyboard('{Escape}');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  it('an unknown address says so and leads back; an old known one goes to its view', async () => {
    go('/some/old/page');
    expect(h1s().map((h) => h.textContent)).toEqual(['There is no page here']);
    expect(screen.getByRole('link', { name: /Back to the start/ }).getAttribute('href')).toBe('/');
    await userEvent.setup().click(screen.getByRole('link', { name: 'See the projects' }));
    await waitFor(() => expect(h1s()[0]!.textContent).toBe('My projects'));
    expect(location.pathname + location.hash).toBe('/#projects');
    cleanup();
    history.replaceState(null, '', '/cv');
    connectNavigation();
    expect(location.pathname + location.hash).toBe('/#resume');
  });

  it('the résumé page holds the résumé itself, with his work and a way back', () => {
    go('#resume');
    const main = screen.getByRole('main');
    for (const name of ['Work', 'Projects', 'Education', 'Skills']) expect(within(main).getByRole('heading', { level: 2, name })).toBeTruthy();
    expect(within(main).getByRole('button', { name: 'Print or save as PDF' })).toBeTruthy();
    expect(within(main).getByRole('link', { name: /Back to the start/ }).getAttribute('href')).toBe('#');
    expect(main.textContent).not.toMatch(/\(\d{4} to/);
  });

  it('renders approved contact details as links', () => {
    go('#contact');
    const hrefs = within(screen.getByRole('main'))
      .getAllByRole('link')
      .map((a) => a.getAttribute('href'));
    expect(hrefs).toEqual([
      '#', // the way back to the start
      'mailto:aayushthapaa213@gmail.com',
      'https://www.linkedin.com/in/aayushthapaa/',
      'https://github.com/aayushthapa213',
      '#resume',
    ]);
  });

  it.each([
    '',
    '#projects',
    '#skills',
    '#education',
    '#chapters',
    ...content.chapters.map((c) => `#chapters/${c.id}`),
    '#resume',
    '#resume/print',
    '#contact',
  ])('view "%s" has exactly one h1 and no empty or TODO links', (hash) => {
    go(hash);
    expect(h1s()).toHaveLength(1);
    for (const a of document.querySelectorAll('a')) {
      const href = a.getAttribute('href');
      expect(href).toBeTruthy();
      expect(href).not.toMatch(/TODO/);
    }
  });
});
