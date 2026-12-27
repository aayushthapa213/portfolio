// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Interview } from '../../src/features/interview/Interview.tsx';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pointer = (fine: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: fine && query === '(pointer: fine)', media: query, addEventListener() {}, removeEventListener() {} }));
const said = () => document.querySelector('[data-said]')!.textContent;

describe('a stage for keyboard and screen reader', () => {
  it.each([['Journey', 'Journey'], ['Skills', 'Skills'], ['About me', 'About me'], ['Projects', 'Projects']])('opening %s is announced at once', async (key, title) => {
    render(<Interview />);
    await userEvent.setup().click(screen.getByRole('button', { name: key }));
    expect(said()).toBe(title);
  });

  it('the Projects panel can be focused, so the keys can scroll it', async () => {
    render(<Interview />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Projects' }));
    const panel = await screen.findByRole('region', { name: 'BuildMyPC' });
    expect(panel.tabIndex).toBe(0);
  });

  it.each([[true, 'keeps'], [false, 'lets go of']])('fine pointer %s: sending a typed question %s the field', async (fine) => {
    pointer(fine);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    render(<Interview />);
    const user = userEvent.setup();
    const field = screen.getByRole('textbox', { name: /Type a question/ });
    await user.type(field, 'who are you{Enter}');
    expect(document.activeElement === field).toBe(fine);
  });

  it('keeps the field after the send button too', async () => {
    pointer(true);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    render(<Interview />);
    const user = userEvent.setup();
    const field = screen.getByRole('textbox', { name: /Type a question/ });
    await user.type(field, 'who are you');
    await user.click(screen.getByRole('button', { name: 'Send question' }));
    expect(document.activeElement).toBe(field);
  });

  it('a recording the browser would not autoplay can be started', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      fireEvent.play(this);
      return Promise.resolve();
    });
    render(<Interview />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Projects' }));
    await user.click(await screen.findByRole('button', { name: 'Play recording' })); // no play event came: it is still
    expect(play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pause recording' })).toBeTruthy();
  });

  it('the recording has a pause button, which turns into play', async () => {
    const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
      fireEvent.pause(this);
    });
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(function (this: HTMLMediaElement) {
      fireEvent.play(this);
      return Promise.resolve();
    });
    render(<Interview />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Projects' }));
    await screen.findByRole('button', { name: 'Play recording' });
    fireEvent.play(document.querySelector('video')!); // autoplay was accepted
    const button = screen.getByRole('button', { name: 'Pause recording' });
    expect(button.className).toContain('iv-round');
    const paused = vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    await user.click(button);
    expect(pause).toHaveBeenCalled();
    paused.mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: 'Play recording' }));
    expect(play).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Pause recording' })).toBeTruthy();
  });
});
