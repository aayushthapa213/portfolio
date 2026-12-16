// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { introLines } from '../../src/data/companion.ts';
import { pickVoice } from '../../src/features/landing/speech.ts';
import { uiStore } from '../../src/stores/uiStore.ts';

const speak = vi.fn();
const cancel = vi.fn();

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  vi.stubGlobal('speechSynthesis', { speak, cancel, getVoices: () => [] });
  speak.mockClear();
  cancel.mockClear();
  sessionStorage.clear();
  history.replaceState(null, '', '/');
  uiStore.setState({ menuOpen: false });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('hero landing', () => {
  it('is one screen: the name, three caption lines, Explore, and no stacked sections', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Aayush Thapa');
    expect(screen.getByText('AI engineer who loves building scalable solutions and learning about intelligent systems.')).toBeTruthy();
    for (const line of introLines) expect(screen.getByText(line)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore Aayush’s world' })).toBeTruthy();
    expect(document.querySelectorAll('main section')).toHaveLength(1);
  });

  it('says nothing until the visitor taps, then speaks every line from inside the tap', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(speak).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Tap to hear' }));
    expect(speak).toHaveBeenCalledTimes(introLines.length);
  });

  it('Mute stops speech and Skip intro hides the lines', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Tap to hear' }));
    cancel.mockClear();
    await user.click(screen.getByRole('button', { name: 'Mute' }));
    expect(cancel).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(screen.queryByText(introLines[0]!)).toBeNull();
  });

  it('the recruiter shortcut is a dialog with the three links, Esc closes it, focus returns', async () => {
    const user = userEvent.setup();
    render(<App />);
    const open = screen.getByRole('button', { name: /Show me the work/ });
    await user.click(open);
    const dialog = await screen.findByRole('dialog');
    expect([...dialog.querySelectorAll('a')].map((a) => a.getAttribute('href'))).toEqual(['#projects', '#contact', '#resume']);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(open);
  });
});

describe('voice choice', () => {
  const v = (lang: string, localService = true) => ({ lang, localService, name: lang }) as SpeechSynthesisVoice;
  it('prefers en-IN, then a local English voice, and none when there is no English', () => {
    expect(pickVoice([v('fr-FR'), v('en-US'), v('en-IN', false)])?.lang).toBe('en-IN');
    expect(pickVoice([v('en-GB', false), v('en-US')])?.lang).toBe('en-US');
    expect(pickVoice([v('fr-FR')])).toBeNull();
  });
});
