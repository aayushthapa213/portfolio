// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readEvents } from '../../src/features/interview/client.ts';
import { frameStep } from '../../src/features/interview/face/dotFace.ts';
import { InterviewHeader } from '../../src/features/interview/InterviewHeader.tsx';
import { Interview } from '../../src/features/interview/Interview.tsx';
import { contactInfo, milestones, PRIVACY, skillGroups, stageProjects, TITLE, ROLE, proofsOf, strongest, topicLine } from '../../src/features/interview/facts.ts';
import { ANSWERS } from '../../src/features/interview/brain/answers.ts';
import { journey } from '../../src/features/interview/brain/journey.ts';
import { MAX_SPOKEN_CHARS } from '../../src/features/interview/contract.ts';
import { AAYUSH_FACTS } from '../../worker/aayush.ts';
import { setSuspended } from '../../src/features/interview/lifecycle.ts';
import { ALL, createSession, type Deps } from '../../src/features/interview/session.ts';
import { createListener } from '../../src/features/interview/listener.ts';
import { safeStorage } from '../../src/features/interview/storage.ts';
import { answerOffline, mockAsk } from '../../src/features/interview/offline.ts';

afterEach(() => {
  cleanup();
  setSuspended(false);
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const text = (s: string) => new ReadableStream<Uint8Array>({ start: (c) => (c.enqueue(new TextEncoder().encode(s)), c.close()) });

describe('facts shown on the landing', () => {
  it('lists the four projects in the agreed order, with the verified name and no status or TODO', () => {
    const p = stageProjects();
    expect(p.map((x) => x.slug)).toEqual(['buildmypc', 'lamjung-drop', 'shopit-nepal', 'ird-coupon-checker']);
    expect(p[3]!.name).toBe('IRD Bill Coupon Checker');
    for (const x of p) {
      expect(x.stack.length).toBeLessThanOrEqual(5);
      expect(JSON.stringify(x)).not.toMatch(/TODO|Completed|Prototype|In progress/i);
    }
    expect(p[2]!.line).toContain('personal rebuild, not the official site');
    expect(JSON.stringify(p[1])).not.toMatch(/family/i);
  });

  it('says the title line and the open-to-work line, never "AI engineer" as a title', () => {
    expect(TITLE).toBe('Full-stack developer building AI-powered apps');
    expect(ROLE).toBe('Open to AI engineering and development roles');
    expect(TITLE).not.toMatch(/AI engineer/);
  });

  it('shows BCA as 2022 to now with no end date, skills with no percentages, and contact links', () => {
    const bca = milestones().find((m) => m.id === 'bca')!;
    expect(bca.years).toMatch(/^2022 to now/);
    expect(JSON.stringify(skillGroups())).not.toMatch(/%/);
    expect(contactInfo().email).toContain('@');
  });
});

describe('the way of working line', () => {
  it('is the new sentence wherever he says it', () => {
    const now = 'I use AI agents to build faster, and I make the decisions.';
    expect(topicLine('about')).toContain(now);
    expect(ANSWERS.find((a) => a.id === 'agents')!.text).toContain(now);
    expect(AAYUSH_FACTS).toContain(now);
    expect(ANSWERS.find((a) => a.id === 'why-hire')!.text).toContain('I use AI agents to build faster');
    expect(JSON.stringify([ANSWERS.map((a) => a.text), AAYUSH_FACTS, topicLine('about')])).not.toMatch(/first draft|make the calls/i);
    for (const a of ANSWERS) expect(a.text.length).toBeLessThanOrEqual(MAX_SPOKEN_CHARS);
  });
});

describe('the offline brain and the stream reader', () => {
  it('answers honestly as an AI and never pretends it is private', async () => {
    expect(answerOffline('are you real?').text).toMatch(/AI/);
    const events = [];
    for await (const e of mockAsk({ persona: 'aayush', message: 'show me your projects', history: [], visit: 'v', via: 'text' })) events.push(e);
    expect(events.some((e) => e.t === 'show')).toBe(true);
    expect(events.at(-1)!.t).toBe('done');
  });

  it('parses server-sent events, including split chunks', async () => {
    const out = [];
    for await (const e of readEvents(text('data: {"t":"text","v":"Hi"}\n\ndata: {"t":"done","source":"answer","quota":{"spokenLeft":3,"voice":true}}\n\n'))) out.push(e);
    expect(out.map((e) => e.t)).toEqual(['text', 'done']);
  });
});

describe('the landing page', () => {
  it('keeps "AI version of Aayush" in the header, its one fixed place', () => {
    render(<InterviewHeader />);
    expect(within(screen.getByRole('banner')).getByText('AI version of Aayush')).toBeTruthy();
  });

  it('shows the label, title, role, topic keys, text field and a quiet world link before anything loads', () => {
    render(<Interview />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe("Hi, I'm Aayush. Ask me anything.");
    for (const k of ['Projects', 'Skills', 'Journey', 'About me']) expect(screen.getByRole('button', { name: new RegExp(k) })).toBeTruthy();
    expect(screen.getByRole('textbox', { name: /Type a question/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore my world' }).getAttribute('href')).toBe('#journey');
    expect(screen.getByText(/This is an AI\. Your browser's speech service/)).toBeTruthy();
  });

  it('keeps the privacy line beside an open stage until Talk is used: an AI, who hears the mic, who answers', () => {
    render(<Interview />);
    fireEvent.click(screen.getByRole('button', { name: /Projects/ }));
    expect(document.querySelector('.iv-privacy')!.textContent).toMatch(/an AI.*browser's speech service hears the mic.*Cloudflare AI answers/);
  });

  it('brings the privacy line back on request once Talk has put it away, and never shows its button before that', () => {
    render(<Interview />);
    expect(screen.queryByRole('button', { name: 'Privacy' })).toBeNull();
    cleanup();
    safeStorage.setItem('iv:used', '1');
    render(<Interview />);
    expect(document.querySelector('.iv-privacy')).toBeNull();
    const button = screen.getByRole('button', { name: 'Privacy' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(document.getElementById(button.getAttribute('aria-controls')!)!.textContent).toBe(PRIVACY);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('status').some((s) => s.textContent === PRIVACY)).toBe(true);
    fireEvent.click(button);
    expect(document.querySelector('.iv-privacy')).toBeNull();
    // an open stage has no room for it; Close brings the button back
    fireEvent.click(screen.getByRole('button', { name: /Projects/ }));
    expect(screen.queryByRole('button', { name: 'Privacy' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close Projects' }));
    expect(screen.getByRole('button', { name: 'Privacy' })).toBeTruthy();
  });

  it('has Close from the first moment of a stage, also while the rest of it still loads', () => {
    render(<Interview />);
    fireEvent.click(screen.getByRole('button', { name: /Projects/ }));
    expect(document.querySelector('.iv-project')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close Projects' }));
    expect(document.querySelector('.iv-stage')).toBeNull();
  });

  it('opens the projects stage one at a time, from a topic key, and moves with Next', async () => {
    render(<Interview />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Projects/ }));
    expect(await screen.findByText('1 of 4')).toBeTruthy();
    expect(await screen.findByRole('heading', { name: 'BuildMyPC' })).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Next project' }));
    expect(await screen.findByText('2 of 4')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All projects' }).getAttribute('href')).toBe('#projects');
  });

  it('typing a question never calls the AI speech endpoint', async () => {
    const f = vi.fn(async (url: RequestInfo | URL) => (String(url).includes('/api/') ? new Response('', { status: 503 }) : new Response('', { status: 404 })));
    vi.stubGlobal('fetch', f);
    render(<Interview />);
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: /Type a question/ }), 'tell me about your projects{Enter}');
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(f.mock.calls.some(([u]) => String(u).includes('/api/tts'))).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('covering the landing', () => {
  it('runs no frame callback and has no live region while the world covers it', async () => {
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    render(<Interview />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    act(() => setSuspended(true));
    raf.mockClear();
    await act(async () => void (await new Promise((r) => setTimeout(r, 80))));
    expect(raf).not.toHaveBeenCalled();
    expect(document.querySelector('.iv-sr[role="status"]')).toBeNull();
    expect(document.querySelector('[data-stage]')).toBeNull();
  });
});

/** The state machine on its own, with stand-ins for the network, the microphone and the voice. */
function machine(over: Partial<Deps> = {}, left = 5) {
  let heard: Parameters<Deps['listener']['start']>[0] | null = null;
  const deps: Deps = {
    ask: vi.fn(async (_req, on) => {
      on({ t: 'text', v: 'Hello there.' });
      on({ t: 'done', source: 'answer', quota: { spokenLeft: left - 1, voice: true } });
      return { offline: false };
    }),
    quota: async () => ({ spokenLeft: left, voice: true }),
    tts: vi.fn(async () => ({ ok: false as const, why: 'voice-unavailable' as const })),
    clip: async () => null,
    listener: { start: (h) => void (heard = h), stop: () => {}, level: () => 0 },
    speaker: { unlock: () => {}, play: async () => null, stop: () => {}, level: () => 0, destroy: () => {} },
    canListen: () => true,
    reduced: true,
    storage: sessionStorage,
    ...over,
  };
  const session = createSession(deps);
  return { session, deps, say: (t: string) => heard?.onEnd(t), problem: (p: 'blocked' | 'unsupported') => heard?.onProblem(p as never), start: () => heard?.onStart(), s: () => session.store.getState() };
}

describe('the conversation', () => {
  it('counts voice questions only in a voice session, and ends the last one with the text field in focus', async () => {
    const m = machine({}, 1);
    await m.session.init();
    expect(m.s().on).toBe(false);
    m.session.toggleMic();
    m.start();
    expect(m.s()).toMatchObject({ on: true, phase: 'listening' });
    m.say('what do you do');
    await vi.waitFor(() => expect(m.s().notice).toBe('limit'));
    expect(m.s()).toMatchObject({ on: false, phase: 'idle', focusField: 1 });
  });

  it('says so when the voice of the day runs out on an answer, instead of listening over the notice', async () => {
    const m = machine({
      ask: vi.fn(async (_req, on) => {
        on({ t: 'text', v: 'Hello there.' });
        on({ t: 'done', source: 'model', quota: { spokenLeft: 3, voice: false } });
        return { offline: false };
      }),
    });
    await m.session.init();
    m.session.toggleMic();
    m.say('who are you');
    await vi.waitFor(() => expect(m.s().phase).toBe('idle'));
    expect(m.s()).toMatchObject({ notice: 'budget', on: false, focusField: 1 });
  });

  it('a blocked microphone says so and points at the text field', () => {
    const m = machine();
    m.session.toggleMic();
    m.problem('blocked');
    expect(m.s()).toMatchObject({ notice: 'mic-blocked', on: false, focusField: 1 });
  });

  it('the talk button stops him, keeps the stage, and lights the whole timeline', () => {
    const m = machine();
    void m.session.showTopic('journey');
    expect(m.s()).toMatchObject({ phase: 'speaking', topic: 'journey', stage: { kind: 'journey', step: 0 } });
    m.session.toggleMic();
    expect(m.s()).toMatchObject({ phase: 'idle', stage: { kind: 'journey', step: ALL } });
  });

  it('goes from one topic to another without closing the stage', () => {
    const m = machine();
    void m.session.showTopic('projects');
    void m.session.showTopic('skills');
    expect(m.s()).toMatchObject({ topic: 'skills', stage: { kind: 'skills' } });
  });
});

describe('the controls', () => {
  it('the talk button always shows an icon, and all four topic keys stay when a stage is open', async () => {
    render(<Interview />);
    const user = userEvent.setup();
    expect(screen.getByRole('button', { name: 'Talk to Aayush' }).querySelector('svg')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Journey' }));
    await screen.findByRole('region', { name: 'Timeline' });
    expect(screen.getByRole('button', { name: 'Stop speaking' }).querySelector('.iv-stop')).toBeTruthy();
    for (const k of ['Projects', 'Skills', 'Journey', 'About me']) expect(screen.getByRole('button', { name: k })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Journey' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByText(/voice questions? left/)).toBeNull();
    // the whole road is there from the start
    expect(document.querySelectorAll('.iv-journey li')).toHaveLength(milestones().length);
  });
});

it('a frame stamped before the face was made does not move the head backwards in time', () => {
  expect(frameStep(1000, 1400)).toBe(0);
  expect(frameStep(1016, 1000)).toBeCloseTo(0.016);
  expect(frameStep(9000, 1000)).toBe(0.033);
});

describe('skills, less at once', () => {
  it('shows two skills a group with proof links, and opens one group at a time to all of them', async () => {
    render(<Interview />);
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Skills' }));
    const list = await screen.findByRole('region', { name: 'Skills list' });
    const groups = skillGroups();
    expect(list.querySelectorAll('.iv-top li')).toHaveLength(groups.length * 2);
    for (const g of groups) expect(proofsOf(strongest(g)).length).toBeGreaterThan(0);
    for (const g of groups) for (const s of strongest(g)) expect(proofsOf(strongest(g)).some((p) => s.projects.some((q) => q.slug === p.slug))).toBe(true);
    const heads = within(list).getAllByRole('button', { expanded: false });
    expect(heads).toHaveLength(groups.length);
    await user.click(heads[1]!);
    expect(within(list).getAllByRole('button', { expanded: true })).toHaveLength(1);
    expect(list.querySelectorAll('[data-open] li')).toHaveLength(groups[1]!.skills.length);
    expect(list.querySelectorAll('.iv-top')).toHaveLength(0);
  });
});

describe('second review: faults a visitor could hit', () => {
  it('Stop, then Talk again, while the permission prompt is open leaves only the newer microphone on', async () => {
    const grants: ((s: MediaStream) => void)[] = [];
    vi.stubGlobal('webkitSpeechRecognition', class { start() {} abort() {} });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise((r) => grants.push(r)) } });
    const mic = () => {
      const stop = vi.fn();
      return { stop, stream: { getTracks: () => [{ stop }] } as unknown as MediaStream };
    };
    const h = () => ({ onStart: vi.fn(), onInterim: vi.fn(), onEnd: vi.fn(), onProblem: vi.fn() });
    const [a, b, first, second] = [mic(), mic(), h(), h()];
    const l = createListener();
    l.start(first);
    l.stop();
    l.start(second);
    grants[0]!(a.stream);
    grants[1]!(b.stream);
    await new Promise((r) => setTimeout(r, 10));
    expect(a.stop).toHaveBeenCalled();
    expect(first.onStart).not.toHaveBeenCalled();
    expect(second.onStart).toHaveBeenCalledTimes(1);
    expect(b.stop).not.toHaveBeenCalled();
    l.stop();
    expect(b.stop).toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('keeps working in memory when site storage is blocked', () => {
    const denied = () => {
      throw new DOMException('denied', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
    safeStorage.setItem('iv:probe', '1');
    expect(safeStorage.getItem('iv:probe')).toBe('1');
    render(<Interview />);
    expect(screen.getByRole('button', { name: 'Talk to Aayush' })).toBeTruthy();
  });

  it('gives the face a new canvas after the world covered the page', () => {
    const { container } = render(<Interview />);
    const before = container.querySelector('.iv-face');
    act(() => setSuspended(true));
    act(() => setSuspended(false));
    expect(container.querySelector('.iv-face')).not.toBe(before);
  });
});

describe('the Journey road', () => {
  it('shows work then study, each newest first, without grade 5', () => {
    expect(milestones().map((m) => m.id)).toEqual(['coordinator', 'junior-editor', 'podcast', 'bca', 'plus-two', 'see']);
    expect(journey.some((e) => e.id === 'primary')).toBe(true);
    expect(JSON.stringify(ANSWERS.find((a) => a.id === 'journey'))).not.toMatch(/Lamjung and/);
  });

  it('puts Work first in reading order, and lists the entries in the order he says them', async () => {
    render(<Interview />);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Journey' }));
    const road = await screen.findByRole('region', { name: 'Timeline' });
    expect([...road.querySelectorAll('h3')].map((h) => h.textContent)).toEqual(['Work', 'Study']);
    expect([...road.querySelectorAll('li b')].map((b) => b.textContent)).toEqual(milestones().map((m) => m.title));
    expect(road.textContent).not.toMatch(/grade 5|Manakamana/i);
  });
});

describe('what a screen reader is told', () => {
  const REPLY = 'Hello there, I build web apps.';
  const done = { t: 'done', source: 'answer', quota: { spokenLeft: 3, voice: true } } as const;
  const answers: Deps['ask'] = async (_req, on) => {
    on({ t: 'text', v: REPLY });
    on(done);
    return { offline: false };
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  /** Every value the live region takes. */
  const heardBy = (m: ReturnType<typeof machine>) => {
    const said: string[] = [];
    m.session.store.subscribe((s, p) => {
      if (s.announce !== p.announce && s.announce) said.push(s.announce);
    });
    return said;
  };
  /** A voice that plays until the test ends it, or he is stopped. */
  const playing = () => {
    let end = () => {};
    const speaker: Deps['speaker'] = { unlock: () => {}, play: async () => ({ duration: 1, ended: new Promise<void>((r) => (end = r)) }), stop: () => end(), level: () => 0, destroy: () => {} };
    return { speaker, end: () => end() };
  };

  it('a typed answer without sound is announced whole as soon as it is in, before the words are out, and once', async () => {
    const m = machine({ ask: answers });
    const said = heardBy(m);
    const sent = m.session.submit('hello');
    await flush();
    expect(m.s()).toMatchObject({ announce: REPLY, revealed: 0 });
    await sent;
    expect(said).toEqual([REPLY]);
  });

  it('the same answer asked for twice is announced both times', async () => {
    const m = machine({ ask: answers });
    const said = heardBy(m);
    await m.session.submit('hello');
    await m.session.submit('hello');
    expect(said).toEqual([REPLY, REPLY]);
  });

  it('with his voice playing it waits for him to finish, then announces once', async () => {
    const voice = playing();
    const m = machine({ clip: async () => new ArrayBuffer(1), speaker: voice.speaker, ask: async (_req, on) => {
      on({ t: 'text', v: REPLY });
      on({ ...done, clip: 'hello' });
      return { offline: false };
    } });
    const said = heardBy(m);
    const sent = m.session.submit('hello');
    await new Promise((r) => setTimeout(r, 120));
    expect(m.s()).toMatchObject({ announce: '', phase: 'speaking' });
    voice.end();
    await sent;
    expect(said).toEqual([REPLY]);
  });

  it('cut off while the answer is still coming: the rest is never announced', async () => {
    let finish!: () => void;
    const m = machine({
      ask: async (_req, on) => {
        on({ t: 'text', v: 'Hello there,' });
        await new Promise<void>((r) => (finish = r));
        on({ t: 'text', v: ' I build web apps.' });
        on(done);
        return { offline: false };
      },
    });
    const said = heardBy(m);
    const sent = m.session.submit('hello');
    await flush();
    m.session.cut();
    finish();
    await sent;
    expect(said).toEqual([]);
  });

  it('cut off while he is speaking: nothing more is announced', async () => {
    const voice = playing();
    const m = machine({ clip: async () => new ArrayBuffer(1), speaker: voice.speaker, ask: async (_req, on) => {
      on({ t: 'text', v: REPLY });
      on({ ...done, clip: 'hello' });
      return { offline: false };
    } });
    const said = heardBy(m);
    const sent = m.session.submit('hello');
    await new Promise((r) => setTimeout(r, 60));
    m.session.cut();
    await sent;
    expect(said).toEqual([]);
  });

  it('keeps the offline notice and the answer in separate regions, so both are read', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    render(<Interview />);
    await userEvent.setup().type(screen.getByRole('textbox', { name: /Type a question/ }), 'are you real?{Enter}');
    await waitFor(() => expect(document.querySelector('[data-said]')!.textContent).toMatch(/AI version/));
    expect(document.querySelector('.iv-sr[role="status"]:not([data-said])')!.textContent).not.toBe('');
    vi.unstubAllGlobals();
  });
});
