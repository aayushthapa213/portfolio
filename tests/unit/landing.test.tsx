// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatHost } from '../../src/features/chat/index.ts';
import { SoundProvider } from '../../src/features/sound/index.ts';
import { SiteHeader } from '../../src/components/navigation/SiteHeader.tsx';
import { heroKicker, introLines } from '../../src/data/companion.ts';
import { Landing, OPEN_CHAT } from '../../src/features/landing/Landing.tsx';
import { landingStore } from '../../src/features/landing/landingStore.ts';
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

/** The old robot landing is no longer the home page; it is still in the repo, so it is tested on its own. */
function App() {
  return (
    <SoundProvider>
      <SiteHeader route={{ view: 'projects' } as never} />
      <main>
        <Landing Live={() => null} />
      </main>
      <ChatHost place="home" />
    </SoundProvider>
  );
}

describe('hero landing', () => {
  it('is one screen: the name, the line, the robot\'s kicker, Explore, Talk to me, and no stacked sections', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Aayush Thapa');
    expect(screen.getByText('Web developer building AI-powered web apps')).toBeTruthy();
    expect(screen.getByText('& final-semester BCA student.')).toBeTruthy();
    expect(screen.getByText(heroKicker)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Enter 3D world/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Talk to me' })).toBeTruthy();
    expect(document.querySelectorAll('main section')).toHaveLength(1);
  });

  it('Talk to me asks for the chat panel with the aj:open-chat event', async () => {
    render(<App />);
    const heard = vi.fn();
    addEventListener(OPEN_CHAT, heard);
    try {
      await userEvent.setup().click(screen.getByRole('button', { name: 'Talk to me' }));
      expect(heard).toHaveBeenCalledTimes(1);
    } finally {
      removeEventListener(OPEN_CHAT, heard);
    }
  });

  it('the bubble captions each spoken line while the robot speaks', () => {
    render(<App />);
    act(() => landingStore.setState({ speaking: 1 }));
    expect(screen.getByText(introLines[1]!)).toBeTruthy();
    expect(screen.queryByText(heroKicker)).toBeNull();
    act(() => landingStore.setState({ speaking: -1 }));
    expect(screen.getByText(heroKicker)).toBeTruthy();
  });

  it('says nothing until the visitor taps, then speaks every line from inside the tap', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(speak).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Tap to play audio' }));
    expect(speak).toHaveBeenCalledTimes(introLines.length);
  });

  it('Stop audio stops speech and Skip intro hides the card text', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('button', { name: 'Tap to play audio' }));
    cancel.mockClear();
    act(() => landingStore.setState({ speaking: 0 }));
    await user.click(screen.getByRole('button', { name: 'Stop audio' }));
    expect(cancel).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Skip intro' }));
    expect(screen.queryByText(heroKicker)).toBeNull();
  });

  it('Explore work and Skip directly to projects both go to the projects route', () => {
    render(<App />);
    for (const name of ['Explore work', 'Skip directly to projects']) expect(screen.getByRole('link', { name }).getAttribute('href')).toBe('#projects');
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

  it('hides Tap to play audio, says why, and keeps the captions', () => {
    voices = android;
    render(<App />);
    expect(screen.queryByRole('button', { name: 'Tap to play audio' })).toBeNull();
    expect(screen.getByText('Voice coming soon on this device')).toBeTruthy();
    expect(screen.getByText(heroKicker)).toBeTruthy();
  });

  it('offers Tap to play audio once a male voice arrives late', () => {
    voices = [];
    render(<App />);
    voices = [voice('Daniel', 'en-GB')];
    act(() => void speechSynthesis.dispatchEvent(new Event('voiceschanged')));
    expect(screen.getByRole('button', { name: 'Tap to play audio' })).toBeTruthy();
  });

  it('does not speak if the voice has gone by the time of the tap', async () => {
    render(<App />);
    const button = screen.getByRole('button', { name: 'Tap to play audio' });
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
      act(() => screen.getByRole('button', { name: 'Tap to play audio' }).click());
      expect(robotStore.getState().state).toBe('speaking');
      act(() => void vi.advanceTimersByTime(5000));
      expect(robotStore.getState().state).toBe('speaking');
    } finally {
      vi.useRealTimers();
    }
  });
});
