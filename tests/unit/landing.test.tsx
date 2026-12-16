// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { introLines } from '../../src/data/companion.ts';
import { MALE_VOICES, pickMaleVoice, resolveNarrator } from '../../src/features/landing/speech.ts';
import { robotStore } from '../../src/stores/robotStore.ts';
import { uiStore } from '../../src/stores/uiStore.ts';

const speak = vi.fn();
const cancel = vi.fn();
const voice = (name: string, lang = 'en-US') => ({ name, lang, localService: true }) as SpeechSynthesisVoice;
let voices: SpeechSynthesisVoice[] = [];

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
  voices = [voice('Microsoft David - English (United States)')];
  vi.stubGlobal('speechSynthesis', Object.assign(new EventTarget(), { speak, cancel, getVoices: () => voices }));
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

describe('male voice allow-list', () => {
  it.each(MALE_VOICES.map((n) => [n]))('accepts %s', (name) => {
    expect(pickMaleVoice([voice('Samantha'), voice(name, 'en-GB')])?.name).toBe(name);
  });
  it('matches the longer names browsers report', () => {
    expect(pickMaleVoice([voice('Microsoft Guy Online (Natural) - English (United States)')])).not.toBeNull();
    expect(pickMaleVoice([voice('Daniel (English (United Kingdom))', 'en-GB')])).not.toBeNull();
  });
  it.each(['Samantha', 'Microsoft Zira - English (United States)', 'Google UK English Female', 'Google US English', 'English United Kingdom', 'Alexa', 'Frederica'])('refuses %s', (name) => {
    expect(pickMaleVoice([voice(name)])).toBeNull();
  });
  it('refuses an allow-listed name in another language', () => {
    expect(pickMaleVoice([voice('Daniel', 'fr-FR')])).toBeNull();
  });
});

describe('a device with no male voice', () => {
  const android = [voice('English United Kingdom', 'en_GB'), voice('English United States', 'en_US')];

  it.each([['Android default voices', android], ['an empty list', []]])('has no narrator: %s', (_, list) => {
    voices = list;
    expect(resolveNarrator()).toBeNull();
    expect(speak).not.toHaveBeenCalled();
  });

  it('hides Tap to hear, says why, and keeps the captions', () => {
    voices = android;
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Tap to hear' })).toBeNull();
    expect(screen.getByText('Voice coming soon on this device')).toBeTruthy();
    for (const line of introLines) expect(screen.getByText(line)).toBeTruthy();
  });

  it('offers Tap to hear once a male voice arrives late', () => {
    voices = [];
    render(<App />);
    voices = [voice('Daniel', 'en-GB')];
    act(() => void speechSynthesis.dispatchEvent(new Event('voiceschanged')));
    expect(screen.getByRole('button', { name: 'Tap to hear' })).toBeTruthy();
  });

  it('does not speak if the voice has gone by the time of the tap', async () => {
    render(<App />);
    const button = screen.getByRole('button', { name: 'Tap to hear' });
    voices = android;
    await userEvent.setup().click(button);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe('talk loop', () => {
  it('runs from the tap with no speech events at all, and outlasts the arrival wave', () => {
    vi.useFakeTimers();
    try {
      render(<App />);
      act(() => screen.getByRole('button', { name: 'Tap to hear' }).click());
      expect(robotStore.getState().state).toBe('speaking');
      act(() => void vi.advanceTimersByTime(5000));
      expect(robotStore.getState().state).toBe('speaking');
    } finally {
      vi.useRealTimers();
    }
  });
});
