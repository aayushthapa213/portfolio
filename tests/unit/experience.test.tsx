// @vitest-environment jsdom
/** jsdom has no WebGL: the lazy canvas module is replaced, so no test renders three. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../src/app/App.tsx';
import { decideQuality, tierFromSignals } from '../../src/app/boot.ts';
import { cameraReducer, EXHIBITS, journeyReducer, keyCommand, startJourney, STOPS, stopForChapter, type JourneyAction } from '../../src/experience/cameraStops.ts';
import { onContextLost } from '../../src/experience/contextLoss.ts';
import { JourneyHud, type Panel } from '../../src/experience/JourneyHud.tsx';
import { renderBudget } from '../../src/experience/tiers.ts';
import { STATION_SKILLS } from '../../src/experience/StoryCard.tsx';
import ChamberScene from '../../src/experience/scene/ChamberScene.tsx';
import WorkshopScene from '../../src/experience/scene/WorkshopScene.tsx';
import { guideLines, linesFor } from '../../src/data/companion.ts';
import { content } from '../../src/data/content.ts';
import { textOf, valueOf } from '../../src/data/select.ts';
import GalleryScene from '../../src/experience/scene/GalleryScene.tsx';
import { RobotModel } from '../../src/experience/robot/RobotModel.tsx';
import { activeRobot, aayushJr, robotExpressive } from '../../src/experience/robot/adapters.ts';
import { SoundProvider } from '../../src/features/sound/index.ts';
import { ModelFallback } from '../../src/experience/scene/ModelFallback.tsx';
import FinaleScene from '../../src/experience/scene/FinaleScene.tsx';
import HorizonScene from '../../src/experience/scene/HorizonScene.tsx';
import { Prop } from '../../src/experience/scene/Props.tsx';
import { experienceStore, readSavedFallback } from '../../src/stores/experienceStore.ts';
import { uiStore } from '../../src/stores/uiStore.ts';

const canvasStop = vi.hoisted(() => ({ index: 0 }));
vi.mock('../../src/experience/ExperienceCanvas.tsx', async () => {
  const { ProjectLink } = await import('../../src/features/projects/ProjectLink.tsx');
  const { JourneyHud } = await import('../../src/experience/JourneyHud.tsx');
  return {
    default: ({ caseStudyOpen, onExit }: { caseStudyOpen: boolean; onExit: () => void }) => (
      <div data-testid="canvas">
        <JourneyHud stop={canvasStop.index} dispatch={() => {}} panel={null} setPanel={() => {}} caseStudyOpen={caseStudyOpen} onExit={onExit} />
        <ProjectLink slug="buildmypc">Exhibit</ProjectLink>
      </div>
    ),
  };
});

const useGLTF = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('404 models/robot-expressive.glb');
  }),
);
vi.mock('@react-three/drei', () => ({ useGLTF }));

const state = () => experienceStore.getState();
const capable = () =>
  experienceStore.setState({ tier: 2, quality: 'high', canRender3d: true, mode: '2d', fallback2d: false, notice: null });

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => {});
  // These tests drive the first world's controls, which live behind ?world=1.
  history.replaceState(null, '', '/?world=1');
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

  it('starts a phone on High unless the visitor saved a choice', () => {
    const tier = tierFromSignals({ webgl2: true, renderer: 'Adreno (TM) 740', hardwareConcurrency: 8, coarsePointer: true, screenWidth: 390 });
    expect(tier).toBe(1);
    expect(decideQuality({ tier, liteParam: false, saved: null })).toBe('high');
    expect(decideQuality({ tier, liteParam: false, saved: 'balanced' })).toBe('balanced');
  });

  it('gives each tier a pixel ratio cap', () => {
    expect(renderBudget('balanced')).toMatchObject({ dpr: [1, 1.25], antialias: false });
    expect(renderBudget('high')).toMatchObject({ dpr: [1, 2], antialias: true });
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
    expect(STOPS[stopForChapter('horizon')!]!.id).toBe('horizon_0');
    expect(STOPS[stopForChapter('finale')!]!.id).toBe('finale_0');
  });

  it('walks Prologue, Valley, Terrace, workshop and back, fading only between scenes', () => {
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
    expect(ids()).toEqual(['finale_1', 'finale_1']);
    act({ type: 'goto', index: 3 });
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

  it('opens the guide from a button, then Esc closes one layer per press', async () => {
    const user = userEvent.setup();
    const onExit = vi.fn();
    render(<Hud onExit={onExit} />);
    const talk = screen.getByRole('button', { name: 'Aayush Jr. says' });
    await user.click(talk);
    expect(screen.getByRole('region', { name: 'Aayush Jr.' }).textContent).toContain('Others begin with a question.');
    expect(screen.getByRole('region', { name: 'Aayush Jr.' }).textContent).not.toContain('TODO');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('region', { name: 'Aayush Jr.' })).toBeNull();
    expect(document.activeElement).toBe(talk);
    expect(onExit).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(onExit).toHaveBeenCalledOnce();
  });

  it('has a compact menu with the fast lane, mute and a quality downgrade', async () => {
    const user = userEvent.setup();
    render(
      <SoundProvider>
        <Hud onExit={() => {}} />
      </SoundProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Menu' }));
    const menu = within(screen.getByRole('group', { name: 'Menu' }));
    expect(menu.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['#projects', '#resume', '#contact']);
    const mute = menu.getByRole<HTMLInputElement>('checkbox', { name: 'Mute sound' });
    expect(mute.checked).toBe(true); // muted until the visitor asks for sound
    await user.click(mute);
    expect(mute.checked).toBe(false);
    await user.click(menu.getByRole('radio', { name: 'Balanced' }));
    expect(state().quality).toBe('balanced');
  });

  it('changes view with arrows and opens the map with M', async () => {
    const user = userEvent.setup();
    render(<Hud onExit={() => {}} />);
    screen.getByRole('button', { name: 'Aayush Jr. says' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByText(/view 2 of/)).toBeTruthy();
    await user.keyboard('m');
    expect(screen.getByRole('navigation', { name: 'Journey map' })).toBeTruthy();
  });
});

describe('guide lines', () => {
  it('gives every existing line its approved status', () => {
    // The other gallery stops repeat approved project content instead of separate lines.
    for (const s of STOPS.slice(0, 4)) expect(linesFor(s.id)).toHaveLength(1);
    expect(linesFor('gallery_1')).toHaveLength(1);
    expect(guideLines.every((line) => line.approved)).toBe(true);
    for (const s of STOPS.filter((s) => ['workshop', 'chamber', 'horizon', 'finale'].includes(s.scene))) expect(linesFor(s.id)).toHaveLength(1);
    expect(linesFor('nowhere')).toEqual([]);
  });
});

describe('missing robot model', () => {
  it('shows the placeholder, keeps 3D on, and never asks for Draco', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state().enter3d();
    render(
      <ModelFallback fallback={<p>placeholder</p>}>
        <RobotModel animate />
      </ModelFallback>,
    );
    expect(screen.getByText('placeholder')).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith('/models/aayush-jr.glb', false, true);
    expect(useGLTF).toHaveBeenCalledWith('/models/robot-expressive.glb', false, true);
    expect(state()).toMatchObject({ mode: '3d', fallback2d: false });
    vi.restoreAllMocks();
  });
});

describe('Aayush Jr. adapter', () => {
  it('uses the new model, maps states to exported clips, and keeps the stand-in adapter', () => {
    expect(activeRobot).toBe(aayushJr);
    expect(aayushJr.file).toBe('models/aayush-jr.glb');
    expect(aayushJr.states).toEqual({
      idle: { clip: 'Idle' },
      greeting: { clip: 'Wave', once: true },
      listening: { clip: 'Listen' },
      thinking: { clip: 'Think' },
      speaking: { clip: 'Talk', talk: true },
      pointing: { clip: 'Point', once: true },
    });
    expect(robotExpressive.file).toBe('models/robot-expressive.glb');
  });
});

describe('missing props.glb', () => {
  it('keeps the primitive prop', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<Prop name="prop_marker" fallback={<p>primitive marker</p>} />);
    expect(screen.getByText('primitive marker')).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith('/models/env/props.glb', false, true);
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
    expect(location.hash).toBe('#chapters/prologue');
    vi.useRealTimers();
  });
});

describe('gallery exhibits', () => {
  const hud = (stop: number, onHighlight?: (slug: string | null) => void) =>
    render(
      <JourneyHud stop={stop} dispatch={() => {}} panel={null} setPanel={() => {}} caseStudyOpen={false} onExit={() => {}} onHighlight={onHighlight} />,
    );
  const first = STOPS.findIndex((s) => s.scene === 'gallery');
  const links = () => within(screen.getByRole('navigation', { name: 'Exhibits' })).getAllByRole('link');
  /** This site is a project too, but it has no place inside its own world. */
  const walked = content.projects.filter((p) => p.slug !== 'this-portfolio');

  it('has a stop for every project, in the order of the walk', () => {
    expect(EXHIBITS.map((e) => e.slug)).toEqual(walked.map((p) => p.slug));
    const hall = STOPS.filter((s) => s.scene === 'gallery');
    expect(hall.map((s) => s.id)).toEqual(Array.from({ length: 7 }, (_, i) => `gallery_${i}`));
    expect(hall.slice(1).map((s) => s.exhibit)).toEqual(EXHIBITS.map((e) => e.slug));
  });

  it('lists a button per bay with its name, with no status label, each deep-linking to its case study', async () => {
    const user = userEvent.setup();
    hud(first);
    expect(links().map((a) => a.textContent)).toEqual(walked.map((p) => textOf(p.name)));
    for (const [i, link] of links().entries()) {
      const { slug } = walked[i]!;
      expect(link.getAttribute('href')).toBe(`/projects/${slug}/`);
      await user.click(link);
      expect(location.pathname + location.hash).toBe(`/projects/${slug}/`);
    }
  });

  it('shows only the current bay on narrow phones until More is open', async () => {
    const user = userEvent.setup();
    hud(first + 2);
    const hidden = () => links().filter((a) => a.parentElement!.className.includes('max-[479px]:hidden'));
    expect(hidden()).toHaveLength(5);
    await user.click(screen.getByRole('button', { name: 'More' }));
    expect(hidden()).toHaveLength(0);
    expect(screen.getByText('All exhibits')).toBeTruthy();
  });

  it('lights the bay whose button has focus', () => {
    const onHighlight = vi.fn();
    hud(first, onHighlight);
    act(() => links()[2]!.focus());
    expect(onHighlight).toHaveBeenLastCalledWith('shopit-nepal');
  });

  it('opens the case study outside the inert world, with focus, and returns focus to the bay button', async () => {
    const user = userEvent.setup();
    canvasStop.index = first;
    render(<App />);
    await user.click(screen.getAllByRole('link', { name: 'Explore my world' })[0]!);
    const link = (await screen.findByRole('navigation', { name: 'Exhibits' })).querySelector<HTMLElement>('[data-project-link="lamjung-drop"]')!;
    await user.click(link);
    const dialog = await screen.findByRole('dialog');
    expect(dialog.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(dialog);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(link.closest('[inert]')).toBeNull();
    expect(document.activeElement).toBe(link);
    canvasStop.index = 0;
  });

  it('keeps a primitive hall when the model fails to load', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state().enter3d();
    const { container } = render(<GalleryScene onCard={() => {}} onOpen={() => {}} highlight={null} onHighlight={() => {}} />);
    expect(container.querySelector('[name="gallery-stub"]')).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith('/models/env/gallery.glb', false, true);
    expect(state()).toMatchObject({ mode: '3d', fallback2d: false });
    vi.restoreAllMocks();
  });

  it('shows the case study from the deep link without 3D', () => {
    go(`#projects/${content.projects[0]!.slug}`);
    expect(screen.getByRole('dialog').textContent).toContain('BuildMyPC');
    expect(stage()).toBeNull();
  });
});

describe('workshop and chamber', () => {
  function Hud({ id }: { id: string }) {
    const [panel, setPanel] = useState<Panel>(null);
    return (
      <JourneyHud
        stop={STOPS.findIndex((s) => s.id === id)}
        dispatch={() => {}}
        panel={panel}
        setPanel={setPanel}
        caseStudyOpen={false}
        onExit={() => {}}
      />
    );
  }
  async function openCard(id: string, button: string, title: string) {
    render(<Hud id={id} />);
    await userEvent.setup().click(screen.getByRole('button', { name: button }));
    return screen.getByRole('region', { name: title });
  }
  const hrefs = (card: HTMLElement) => within(card).getAllByRole('link').map((a) => a.getAttribute('href'));

  it('stands every skill at exactly one station', () => {
    expect(Object.values(STATION_SKILLS).flat().sort()).toEqual(content.skills.map((s) => s.name).sort());
  });

  it.each([
    ['workshop_1', 'Read: web stack', 'Web stack', 'web'],
    ['workshop_2', 'Read: data and ML', 'Data and ML', 'data'],
    ['workshop_3', 'Read: tools and approach', 'Tools and approach', 'tools'],
  ] as const)('%s lists its skills by evidence label, linked to their projects', async (id, button, title, station) => {
    const card = await openCard(id, button, title);
    const names: readonly string[] = STATION_SKILLS[station];
    const skills = content.skills.filter((s) => names.includes(s.name));
    expect(within(card).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(
      [...new Set(skills.map((s) => s.evidence))],
    );
    expect(hrefs(card).sort()).toEqual(skills.flatMap((s) => s.projects.map((slug) => `/projects/${slug}/`)).sort());
  });

  it('offers the education timeline at the workshop door', async () => {
    const card = await openCard('workshop_0', 'Read: education', 'Education');
    expect(within(card).getAllByRole('listitem')).toHaveLength(content.education.length);
  });

  it('shows one chamber card, holding only what the data calls an experiment', async () => {
    const card = await openCard('chamber_1', 'Look: experiments', 'Experiments');
    expect(hrefs(card)).toEqual(['/projects/ml-data-experiments/']);
    expect(card.textContent).not.toContain('TODO');
  });

  it.each([
    ['workshop', WorkshopScene],
    ['chamber', ChamberScene],
  ])('keeps a primitive %s when its model fails to load', (name, Scene) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    state().enter3d();
    const { container } = render(<Scene onCard={() => {}} onOpen={() => {}} highlight={null} onHighlight={() => {}} />);
    expect(container.querySelector(`[name="${name}-stub"]`)).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith(`/models/env/${name}.glb`, false, true);
    expect(state()).toMatchObject({ mode: '3d', fallback2d: false });
    vi.restoreAllMocks();
  });
});

describe('horizon and finale', () => {
  const hud = (stop: number, panel: Panel, dispatch = vi.fn()) => (
    <JourneyHud stop={stop} dispatch={dispatch} panel={panel} setPanel={vi.fn()} caseStudyOpen={false} onExit={vi.fn()} />
  );
  const last = STOPS.length - 1;

  it('offers only the verified interests at the horizon', () => {
    render(hud(STOPS.findIndex((s) => s.id === 'horizon_0'), 'interests'));
    const card = screen.getByRole('region', { name: 'Interests' });
    expect(card.textContent).toContain(valueOf(content.profile.interests)![0]);
    expect(screen.queryByRole('button', { name: /values|direction/i })).toBeNull();
  });

  it('points the finale links at the profile values', () => {
    render(hud(last, 'finale'));
    const panel = screen.getByRole('region', { name: 'The Meeting Place' });
    const href = (name: RegExp) => within(panel).getByRole('link', { name }).getAttribute('href');
    expect(href(/github\.com/)).toBe(valueOf(content.profile.github));
    expect(href(/linkedin\.com/)).toBe(valueOf(content.profile.linkedin));
    expect(href(/@/)).toBe(`mailto:${valueOf(content.profile.email)}`);
    expect(href(/See the projects/)).toBe('#projects');
    expect(panel.textContent).toContain(valueOf(content.profile.summary));
    expect(href(/Download résumé/)).toBe(valueOf(content.profile.resumePdf));
    expect(within(panel).getByRole('navigation', { name: 'Chapters' })).toBeTruthy();
  });

  it('restarts at the first shot and moves focus to the way forward', () => {
    experienceStore.setState({ mode: '3d', journey: startJourney(last) });
    render(hud(last, 'finale', vi.fn()));
    fireEvent.click(screen.getByRole('button', { name: 'Restart the journey' }));
    expect(state().journey.stop).toBe(0);
    expect(document.activeElement?.textContent).toContain('Next view');
  });

  it.each([
    ['horizon', HorizonScene],
    ['finale', FinaleScene],
  ] as const)('keeps a primitive %s when its model fails', (id, Scene) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<Scene />);
    expect(container.querySelector(`[name="${id}-stub"]`)).toBeTruthy();
    expect(useGLTF).toHaveBeenCalledWith(`/models/env/${id}.glb`, false, true);
    vi.restoreAllMocks();
  });
});

describe('full-screen exploration', () => {
  const page = () => document.getElementById('content')!.parentElement!;
  const cta = () => screen.getAllByRole('link', { name: 'Explore my world', hidden: true })[0]!;

  async function enter() {
    const user = userEvent.setup();
    render(<App />);
    await user.click(cta());
    await screen.findByTestId('canvas');
    return user;
  }

  async function expectBackOnLanding() {
    await waitFor(() => expect(stage()).toBeNull());
    expect(location.hash).toBe('');
    expect(page().hasAttribute('inert')).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.activeElement).toBe(cta());
    expect(state().mode).toBe('2d');
  }

  it('takes over the screen: page inert and locked, focus inside', async () => {
    await enter();
    expect(location.hash).toBe('#journey');
    expect(page().hasAttribute('inert')).toBe(true);
    expect(page().contains(stage())).toBe(false);
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.activeElement).toBe(stage());
    expect(screen.getByRole('heading', { level: 1, hidden: true }).textContent).toBe("Hi, I'm Aayush. Ask me anything.");
  });

  it.each([
    ['the Exit button', (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Exit world' }))],
    ['Esc', (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ['browser Back', async () => act(() => history.back())],
  ])('leaves with %s, back at the same scroll position', async (_name, leave) => {
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    vi.stubGlobal('scrollY', 420);
    const user = await enter();
    await leave(user);
    await expectBackOnLanding();
    expect(scrollTo).toHaveBeenLastCalledWith(0, 420);
  });

  it('asks for browser fullscreen from the click, on touch devices only', async () => {
    const request = vi.fn(() => Promise.reject(new Error('unsupported')));
    document.documentElement.requestFullscreen = request;
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    await enter();
    expect(request).toHaveBeenCalledOnce();
    Reflect.deleteProperty(document.documentElement, 'requestFullscreen');
  });

  it('goes to the landing page from a direct #journey load', async () => {
    go('#journey');
    await screen.findByTestId('canvas');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Exit world' }));
    await expectBackOnLanding();
  });

  it('keeps the world under a case study and returns focus into it', async () => {
    const user = await enter();
    const exhibit = screen.getByRole('link', { name: 'Exhibit' });
    await user.click(exhibit);
    expect(await screen.findByRole('dialog')).toBeTruthy();
    expect(stage()!.hasAttribute('inert')).toBe(true);
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(location.hash).toBe('#journey');
    expect(stage()).toBeTruthy();
    expect(document.activeElement).toBe(exhibit);
  });

  it('ends when a link leads to another page', async () => {
    await enter();
    act(() => {
      location.hash = '#contact';
    });
    await waitFor(() => expect(stage()).toBeNull());
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Say hello'));
    expect(page().hasAttribute('inert')).toBe(false);
    expect(state().mode).toBe('2d');
  });

  it('turns off when Settings drops to Lite', async () => {
    await enter();
    act(() => state().setQuality('lite'));
    expect(stage()).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
  });

  it('no longer calls any chapter text only', () => {
    go('#chapters/horizon');
    expect(screen.queryByText(/3D scene coming/)).toBeNull();
  });

  it('never mounts 3D from a chapter deep link', () => {
    go('#chapters/origins');
    expect(stage()).toBeNull();
    expect(state().mode).toBe('2d');
  });

  it('shows 2D with a notice on a Lite or tier 0 device', () => {
    experienceStore.setState({ tier: 0, quality: 'lite', canRender3d: false });
    go('#journey');
    expect(stage()).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
    expect(screen.getByRole('status').textContent).toContain('Showing the 2D journey');
  });

  it('drops to 2D with a notice when the context is lost', async () => {
    await enter();
    act(() => onContextLost());
    expect(stage()).toBeNull();
    expect(page().hasAttribute('inert')).toBe(false);
    expect(document.documentElement.style.overflow).toBe('');
    expect(screen.getByRole('status').textContent).toContain('3D view stopped');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('The Entrance');
  });
});
