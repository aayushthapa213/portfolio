// @vitest-environment jsdom
/** jsdom has no WebGL: the lazy canvas module is replaced, so no test renders three. */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { decideQuality, tierFromSignals } from '../../src/app/boot.ts';
import { cameraReducer, journeyReducer, keyCommand, startJourney, STOPS, stopForChapter, type JourneyAction } from '../../src/experience/cameraStops.ts';
import { onContextLost } from '../../src/experience/contextLoss.ts';
import { JourneyHud, type Panel } from '../../src/experience/JourneyHud.tsx';
import { renderBudget } from '../../src/experience/tiers.ts';
import { kiriLines, linesFor } from '../../src/data/kiri.ts';
import { content } from '../../src/data/content.ts';
import { KiriModel } from '../../src/experience/scene/KiriModel.tsx';
import { ModelFallback } from '../../src/experience/scene/ModelFallback.tsx';
import { experienceStore, readSavedFallback } from '../../src/stores/experienceStore.ts';
import { uiStore } from '../../src/stores/uiStore.ts';

vi.mock('../../src/experience/ExperienceCanvas.tsx', () => ({
  default: ({ chapter }: { chapter: string | null }) => <div data-testid="canvas">{chapter}</div>,
}));

const useGLTF = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('404 models/kiri.glb');
  }),
);
vi.mock('@react-three/drei', () => ({ useGLTF }));

const state = () => experienceStore.getState();
const capable = () =>
  experienceStore.setState({ tier: 2, quality: 'high', canRender3d: true, mode: '2d', fallback2d: false, notice: null });

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  history.replaceState(null, '', '/');
  sessionStorage.clear();
  uiStore.setState({ menuOpen: false });
  experienceStore.setState({ chapter: 'prologue', sceneReady: false });
  capable();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const stage = () => screen.queryByRole('region', { name: '3D journey' });
const go = (hash: string) => {
  history.replaceState(null, '', hash);
  render(<App />);
};

describe('experience store', () => {
  it('switches between 2D and 3D', () => {
    state().enter3d();
    expect(state().mode).toBe('3d');
    state().exit3d();
    expect(state().mode).toBe('2d');
  });

  it('falls back to 2D for Lite or a tier 0 device', () => {
    state().enter3d();
    state().setQuality('lite');
    expect(state()).toMatchObject({ mode: '2d', canRender3d: false });
    state().enter3d();
    expect(state()).toMatchObject({ mode: '2d', notice: 'unavailable' });
    experienceStore.setState({ tier: 0 });
    state().setQuality('high');
    state().enter3d();
    expect(state().mode).toBe('2d');
  });

  it('stays in 2D for the session after a lost context, whatever the quality', () => {
    state().enter3d();
    onContextLost();
    expect(state()).toMatchObject({ mode: '2d', fallback2d: true, canRender3d: false, notice: 'context-lost' });
    expect(readSavedFallback()).toBe(true);
    state().setQuality('balanced');
    state().enter3d();
    expect(state()).toMatchObject({ mode: '2d', canRender3d: false });
  });

  it('does not remember a failed download across reloads', () => {
    state().fail3d('load-failed');
    expect(state().fallback2d).toBe(true);
    expect(readSavedFallback()).toBe(false);
  });

  it('starts a phone on Balanced unless the visitor saved a choice', () => {
    const tier = tierFromSignals({ webgl2: true, renderer: 'Adreno (TM) 740', hardwareConcurrency: 8, coarsePointer: true, screenWidth: 390 });
    expect(decideQuality({ tier, liteParam: false, saved: null })).toBe('balanced');
    expect(decideQuality({ tier, liteParam: false, saved: 'high' })).toBe('high');
  });

  it('gives each tier a pixel ratio cap', () => {
    expect(renderBudget('balanced')).toMatchObject({ dpr: [1, 1.25], antialias: false });
    expect(renderBudget('high').dpr[1]).toBe(2);
  });
});

describe('camera stops', () => {
  it('steps and clamps', () => {
    expect(cameraReducer(0, { type: 'previous' })).toBe(0);
    expect(cameraReducer(0, { type: 'next' })).toBe(1);
    expect(cameraReducer(STOPS.length - 1, { type: 'next' })).toBe(STOPS.length - 1);
    expect(cameraReducer(0, { type: 'goto', index: 99 })).toBe(STOPS.length - 1);
  });

  it('maps chapters to shots', () => {
    expect(stopForChapter('prologue')).toBe(0);
    expect(stopForChapter('finale')).toBeNull();
  });

  it('walks Prologue, Valley, Terrace, pedestal and back, fading only between scenes', () => {
    let j = startJourney(0);
    const ids = () => [STOPS[j.stop]!.id, STOPS[j.shown]!.id];
    const act = (a: JourneyAction) => (j = journeyReducer(j, a));
    act({ type: 'next' });
    expect(ids()).toEqual(['signal', 'signal']);
    act({ type: 'next' });
    expect(ids()).toEqual(['valley', 'signal']); // the scene has not swapped yet
    act({ type: 'swap' });
    expect(ids()).toEqual(['valley', 'valley']);
    act({ type: 'next' });
    expect(ids()).toEqual(['terrace', 'terrace']);
    act({ type: 'previous' });
    act({ type: 'previous' });
    expect(ids()).toEqual(['signal', 'valley']);
    act({ type: 'next' }); // turning back mid-fade cancels it
    expect(ids()).toEqual(['valley', 'valley']);
    act({ type: 'goto', index: 99 });
    act({ type: 'swap' });
    expect(ids()).toEqual(['pedestal', 'pedestal']);
    act({ type: 'previous' });
    act({ type: 'swap' });
    expect(ids()).toEqual(['terrace', 'terrace']);
  });

  it('cuts instantly under reduced motion', () => {
    expect(journeyReducer(startJourney(1), { type: 'next', instant: true })).toEqual({ stop: 2, shown: 2 });
  });

  it('keeps arrows and M to the focused stage, and ignores modifiers, fields and dialogs', () => {
    const free = { inStage: true, inField: false, blocked: false };
    expect(keyCommand({ key: 'ArrowRight' }, free)).toBe('next');
    expect(keyCommand({ key: 'm' }, free)).toBe('map');
    expect(keyCommand({ key: 'ArrowRight' }, { ...free, inStage: false })).toBeNull();
    expect(keyCommand({ key: 'm' }, { ...free, inStage: false })).toBeNull();
    expect(keyCommand({ key: 'Escape' }, { ...free, inStage: false })).toBe('escape');
    expect(keyCommand({ key: 'ArrowLeft', altKey: true }, free)).toBeNull();
    expect(keyCommand({ key: 'm', ctrlKey: true }, free)).toBeNull();
    expect(keyCommand({ key: 'm' }, { ...free, inField: true })).toBeNull();
    expect(keyCommand({ key: 'Escape' }, { ...free, blocked: true })).toBeNull();
  });
});

describe('journey controls', () => {
  function Hud({ onExit }: { onExit: () => void }) {
    const [panel, setPanel] = useState<Panel>(null);
    const [stop, setStop] = useState(0);
    return (
      <JourneyHud
        stop={stop}
        dispatch={(a) => setStop((i) => cameraReducer(i, a))}
        panel={panel}
        setPanel={setPanel}
        caseStudyOpen={false}
        onExit={onExit}
      />
    );
  }

  it('opens Kiri from a button, then Esc closes one layer per press', async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();
    render(<Hud onExit={onExit} />);
    const talk = screen.getByRole('button', { name: 'Talk to Kiri' });
    await user.click(talk);
    expect(screen.getByRole('region', { name: 'Kiri' }).textContent).toContain('Others begin with a question.');
    expect(screen.getByRole('region', { name: 'Kiri' }).textContent).toContain('TODO');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Kiri' })).toBeNull();
    expect(document.activeElement).toBe(talk);
    expect(onExit).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('has a labelled mute control wired to the store', async () => {
    experienceStore.setState({ muted: true });
    render(<Hud onExit={() => {}} />);
    await userEvent.setup().click(screen.getByRole('checkbox', { name: 'Mute sound' }));
    expect(state().muted).toBe(false);
  });

  it('changes view with arrows and opens the map with M', async () => {
    const user = userEvent.setup();
    render(<Hud onExit={() => {}} />);
    screen.getByRole('button', { name: 'Talk to Kiri' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByText(/view 2 of/)).toBeTruthy();
    await user.keyboard('m');
    expect(screen.getByRole('navigation', { name: 'Journey map' })).toBeTruthy();
  });
});

describe('Kiri lines', () => {
  it('gives every stop its own line, all marked unapproved', () => {
    for (const s of STOPS) expect(linesFor(s.id)).toHaveLength(1);
    expect(kiriLines.filter((l) => l.approved).map((l) => l.stopId)).toEqual([]);
    expect(linesFor('nowhere')).toEqual([]);
  });
});

describe('missing kiri.glb', () => {
  it('shows the placeholder, keeps 3D on, and never asks for Draco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state().enter3d();
    render(
      <ModelFallback fallback={<p>placeholder</p>}>
        <KiriModel animate cue="a" />
      </ModelFallback>,
    );
    expect(screen.getByText('placeholder')).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith('/models/kiri.glb', false, true);
    expect(state()).toMatchObject({ mode: '3d', fallback2d: false });
    vi.restoreAllMocks();
  });
});

describe('slow first frame', () => {
  it('keeps the veil busy and offers 2D after ten seconds', async () => {
    vi.useFakeTimers();
    go('#journey');
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(stage()!.getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('status').textContent).toContain('Loading the journey');
    expect(screen.queryByRole('button', { name: 'Continue in 2D' })).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    act(() => screen.getByRole('button', { name: 'Continue in 2D' }).click());
    expect(stage()).toBeNull();
    expect(state().mode).toBe('2d');
    vi.useRealTimers();
  });
});

describe('gallery pedestal', () => {
  it('opens the existing case study for the first project and returns focus', async () => {
    const user = userEvent.setup();
    const { slug } = content.projects[0]!;
    render(
      <JourneyHud stop={STOPS.length - 1} dispatch={() => {}} panel={null} setPanel={() => {}} caseStudyOpen={false} onExit={() => {}} />,
    );
    const open = screen.getByRole('link', { name: /Open case study/ });
    expect(open.getAttribute('href')).toBe(`#projects/${slug}`);
    await user.click(open);
    expect(location.hash).toBe(`#projects/${slug}`);
  });

  it('shows the case study from the deep link without 3D', () => {
    go(`#projects/${content.projects[0]!.slug}`);
    expect(screen.getByRole('dialog').textContent).toContain('BuildMyPC');
    expect(stage()).toBeNull();
  });
});

describe('mounting the 3D stage', () => {
  it('enters from Explore, keeps the HTML chapter, and leaves with Exit 3D', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('link', { name: 'Explore the Journey' }));
    expect((await screen.findByTestId('canvas')).textContent).toBe('prologue');
    expect(location.hash).toBe('#journey');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
    expect(document.activeElement).toBe(stage());
    await user.click(screen.getByRole('button', { name: 'Exit 3D' }));
    expect(stage()).toBeNull();
    expect(location.hash).toBe('#chapters/prologue');
  });

  it('keeps the stage on a chapter link and drops it on a fast-lane page', async () => {
    const user = userEvent.setup();
    go('#journey');
    await screen.findByTestId('canvas');
    await user.click(screen.getByRole('link', { name: /Next: Chapter 01/ }));
    await waitFor(() => expect(screen.getByTestId('canvas').textContent).toBe('origins'));
    await user.click(screen.getByRole('link', { name: 'Contact' }));
    await waitFor(() => expect(stage()).toBeNull());
    expect(state().mode).toBe('2d');
  });

  it('shows an unbuilt chapter as HTML with a way back', async () => {
    const user = userEvent.setup();
    go('#journey');
    await screen.findByTestId('canvas');
    act(() => {
      location.hash = '#chapters/craft';
    });
    await waitFor(() => expect(stage()).toBeNull());
    expect(screen.getByText(/3D scene coming/)).toBeTruthy();
    await user.click(screen.getByRole('link', { name: 'Go to the 3D journey' }));
    expect(await screen.findByTestId('canvas')).toBeTruthy();
  });

  it('moves the text under the stage with the camera', async () => {
    go('#journey');
    await screen.findByTestId('canvas');
    act(() => state().setStopChapter('creations'));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Gallery of Creations');
    act(() => state().setStopChapter(null));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
  });

  it('never mounts 3D from a chapter deep link', () => {
    go('#chapters/origins');
    expect(stage()).toBeNull();
    expect(state().mode).toBe('2d');
  });

  it('shows 2D with a notice on a Lite device', () => {
    experienceStore.setState({ quality: 'lite', canRender3d: false });
    go('#journey');
    expect(stage()).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
    expect(screen.getByRole('status').textContent).toContain('Showing the 2D journey');
  });

  it('drops to 2D with a notice when the context is lost', async () => {
    go('#journey');
    await screen.findByTestId('canvas');
    act(() => onContextLost());
    expect(stage()).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('3D view stopped');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
  });
});
